/**
 * Backfill del histórico de PUESTOS de cada persona desde padron_historico (legacy, se conserva como
 * histórico) hacia dim_puestos y dim_actividad_hechos. No toca cargos: cargo ≠ puesto.
 *
 * Idempotente. Por defecto es DRY-RUN (solo lecturas, informa qué insertaría).
 * Con --apply inserta, en una transacción.
 *
 *   cd apps/api
 *   DATABASE_URL=... ./node_modules/.bin/tsx scripts/backfill_puestos_desde_padron_historico.ts [--apply]
 *
 * Reglas:
 *  - id_sial_rol de 25/27 caracteres es una clave compuesta legacy (<idsial>-<n>-<cuil>-<n>): el rol real
 *    son los dos primeros segmentos. Se normaliza con ^(\d+-\d+)-\d{11}-\d+$ → grupo 1.
 *  - Por (cuil, rol): desde = primera fecha_asignada, hasta = última fecha_asignada solo si el rol no
 *    aparece en el último snapshot de padron_historico (si aparece, queda abierto). Datos: los del último registro.
 *  - dim_puestos: inserta solo roles que no existen (no modifica filas existentes). efector solo si existe
 *    en dim_efectores; codigo_registro solo si el escalafón coincide con UNA carrera de dim_carreras.
 *  - dim_actividad_hechos: inserta solo pares (cuil, rol) que no existen, con codigo_cargo NULL. No inserta
 *    un período abierto si el rol ya tiene uno abierto (índice único parcial); lo informa.
 *  - Carreras: 19 y 22 están en desuso (19 → 83, 22 → 37) y no se usan para el cruce por nombre;
 *    "Docentes" (cualquier variante) → 07.
 *  - dim_personas: crea solo las personas que faltan y que tienen datos COMPLETOS (nombre, fecha de
 *    nacimiento y sexo) en la tabla legacy `personas` (migración única antes de retirarla). Si faltan
 *    datos no se crean, porque no se puede asegurar que sean reales.
 *  - No crea ni modifica dim_cargos.
 */
import { Prisma, PrismaClient } from '@prisma/client'

const apply = process.argv.includes('--apply')
const prisma = new PrismaClient()

interface Fila {
  cuil: string | null
  rol: string
  desde: Date
  ultima: Date
  hospital_sigla: string | null
  literal_puesto: string | null
  especialidad: string | null
  situacion_revista: string | null
  escalafon: string | null
}

/** Carreras en desuso: no participan del cruce por nombre. */
const CARRERAS_EN_DESUSO = new Set(['19', '22'])
/** Escalafones de padron_historico con carrera fija (normalizados, sin acentos). */
const CARRERA_POR_ESCALAFON: Record<string, string> = {
  'docentes': '07',
  'nueva carrera prof. hosp': '37',
  'nueva carrera administrativa': '83',
}

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const ymd = (d: Date) => d.toISOString().slice(0, 10)

async function main() {
  const [{ ultimo }] = await prisma.$queryRaw<{ ultimo: Date }[]>`SELECT max(fecha_asignada) AS ultimo FROM padron_historico`
  console.log(`[${apply ? 'APPLY' : 'DRY-RUN'}] último snapshot de padron_historico: ${ymd(ultimo)}`)

  // Pares (cuil, rol normalizado) de padron_historico que no están en dim_actividad_hechos.
  const filas = await prisma.$queryRaw<Fila[]>`
    WITH norm AS (
      SELECT regexp_replace(trim(id_sial_rol), '^(\\d+-\\d+)-\\d{11}-\\d+$', '\\1') AS rol,
             nullif(regexp_replace(coalesce(cuil, ''), '\\D', '', 'g'), '') AS cuil,
             fecha_asignada, hospital_sigla, literal_puesto, especialidad, situacion_revista, escalafon
      FROM padron_historico
    ),
    agg AS (
      SELECT cuil, rol,
             min(fecha_asignada) AS desde,
             max(fecha_asignada) AS ultima,
             (array_agg(hospital_sigla    ORDER BY fecha_asignada DESC))[1] AS hospital_sigla,
             (array_agg(literal_puesto    ORDER BY fecha_asignada DESC))[1] AS literal_puesto,
             (array_agg(especialidad      ORDER BY fecha_asignada DESC))[1] AS especialidad,
             (array_agg(situacion_revista ORDER BY fecha_asignada DESC))[1] AS situacion_revista,
             (array_agg(escalafon         ORDER BY fecha_asignada DESC))[1] AS escalafon
      FROM norm GROUP BY cuil, rol
    )
    SELECT a.* FROM agg a
    WHERE NOT EXISTS (
      SELECT 1 FROM dim_actividad_hechos h
      WHERE h.id_sial_rol = a.rol AND h.cuil IS NOT DISTINCT FROM a.cuil
    )`
  console.log(`Pares (cuil, rol) de padron_historico sin período en dim_actividad_hechos: ${filas.length}`)
  if (filas.length === 0) { console.log('Nada para completar.'); return }

  const roles = [...new Set(filas.map((f) => f.rol))]
  const cuils = [...new Set(filas.map((f) => f.cuil).filter((c): c is string => !!c))]
  const [puestosExistentes, abiertos, efectores, carreras, personas] = await Promise.all([
    prisma.$queryRaw<{ id_sial_rol: string }[]>`SELECT id_sial_rol FROM dim_puestos WHERE id_sial_rol = ANY(${roles})`,
    prisma.$queryRaw<{ id_sial_rol: string }[]>`SELECT id_sial_rol FROM dim_actividad_hechos WHERE fecha_hasta IS NULL AND id_sial_rol = ANY(${roles})`,
    prisma.$queryRaw<{ sigla: string }[]>`SELECT sigla FROM dim_efectores`,
    prisma.$queryRaw<{ codigo_registro: string; lit_cod_reg: string; escalafon: string | null }[]>`SELECT codigo_registro, lit_cod_reg, escalafon FROM dim_carreras`,
    prisma.$queryRaw<{ cuil: string }[]>`SELECT cuil FROM dim_personas WHERE cuil = ANY(${cuils})`,
  ])
  const yaHayPuesto = new Set(puestosExistentes.map((r) => r.id_sial_rol))
  const yaHayAbierto = new Set(abiertos.map((r) => r.id_sial_rol))
  const siglas = new Set(efectores.map((e) => e.sigla))
  const conPersona = new Set(personas.map((p) => p.cuil))

  // escalafón (texto libre) → carrera: solo si el nombre normalizado coincide con UNA carrera.
  const porNombre = new Map<string, Set<string>>()
  for (const c of carreras) {
    if (CARRERAS_EN_DESUSO.has(c.codigo_registro)) continue
    for (const n of [c.lit_cod_reg, c.escalafon]) {
      if (!n) continue
      const k = sinAcentos(n)
      porNombre.set(k, (porNombre.get(k) ?? new Set()).add(c.codigo_registro))
    }
  }
  const carreraAmbigua = new Map<string, number>()
  const carreraDe = (esc: string | null): string | null => {
    if (!esc) return null
    const fija = CARRERA_POR_ESCALAFON[sinAcentos(esc)]
    if (fija) return fija
    const set = porNombre.get(sinAcentos(esc))
    if (set?.size === 1) return [...set][0]!
    carreraAmbigua.set(esc, (carreraAmbigua.get(esc) ?? 0) + 1)
    return null
  }

  const hastaDe = (f: Fila) => (f.ultima < ultimo ? f.ultima : null)

  // dim_puestos: una fila por rol nuevo, con los datos del último registro de ese rol.
  const ultimoPorRol = new Map<string, Fila>()
  for (const f of filas) {
    const prev = ultimoPorRol.get(f.rol)
    if (!prev || f.ultima > prev.ultima) ultimoPorRol.set(f.rol, f)
  }
  const puestosNuevos: Prisma.Sql[] = []
  for (const [rol, f] of ultimoPorRol) {
    if (yaHayPuesto.has(rol)) continue
    const efector = f.hospital_sigla && siglas.has(f.hospital_sigla.trim().toUpperCase()) ? f.hospital_sigla.trim().toUpperCase() : null
    puestosNuevos.push(Prisma.sql`(${rol}, ${f.literal_puesto}, ${f.especialidad}, ${efector}, ${f.situacion_revista},
      ${carreraDe(f.escalafon)}, ${ymd(f.desde)}::date, ${hastaDe(f) ? ymd(hastaDe(f)!) : null}::date, ${ymd(f.ultima)}::date)`)
  }

  // dim_actividad_hechos: un período por par (cuil, rol), sin código de cargo.
  const actividades: Prisma.Sql[] = []
  let conflictosAbierto = 0
  for (const f of filas) {
    const hasta = hastaDe(f)
    if (!hasta && yaHayAbierto.has(f.rol)) { conflictosAbierto++; continue }
    actividades.push(Prisma.sql`(${f.rol}, ${f.rol.split('-')[0]!}, ${f.cuil}, NULL, ${f.situacion_revista},
      ${ymd(f.desde)}::date, ${hasta ? ymd(hasta) : null}::date)`)
  }

  // Personas que faltan en dim_personas: solo las que tienen datos completos en la tabla legacy.
  const cuilSinPersonaTmp = cuils.filter((c) => !conPersona.has(c))
  const completas = cuilSinPersonaTmp.length
    ? await prisma.$queryRaw<{ cuil: string }[]>`
        SELECT regexp_replace(p.cuil, '\\D', '', 'g') AS cuil FROM personas p
        WHERE regexp_replace(p.cuil, '\\D', '', 'g') = ANY(${cuilSinPersonaTmp})
          AND p.apellido_nombre IS NOT NULL AND trim(p.apellido_nombre) <> ''
          AND p.fecha_nacimiento IS NOT NULL AND p.sexo IS NOT NULL AND trim(p.sexo) <> ''`
    : []
  const cuilCompletos = completas.map((c) => c.cuil)
  // id_sial (rol más reciente) y activo (tiene algún período abierto) por persona nueva
  const idSialDe = new Map<string, string>()
  const activoDe = new Map<string, boolean>()
  for (const f of [...filas].sort((a, b) => +a.ultima - +b.ultima)) {
    if (!f.cuil) continue
    idSialDe.set(f.cuil, f.rol.split('-')[0]!)
    if (hastaDe(f) === null) activoDe.set(f.cuil, true)
  }

  const personasAfectadas = new Set(filas.map((f) => f.cuil ?? '(sin cuil)')).size
  const cuilSinPersona = cuils.filter((c) => !conPersona.has(c))

  const verbo = apply ? 'insertados' : 'a insertar'
  console.log(`Personas con períodos faltantes: ${personasAfectadas}`)
  console.log(`dim_puestos ${verbo}: ${puestosNuevos.length}`)
  console.log(`dim_actividad_hechos ${verbo}: ${actividades.length}`)
  console.log(`Períodos abiertos omitidos (el rol ya tiene uno abierto): ${conflictosAbierto}`)
  console.log(`CUIL sin dim_personas: ${cuilSinPersona.length} → ${verbo} con datos completos de la tabla legacy: ${cuilCompletos.length}; omitidos por datos incompletos: ${cuilSinPersona.length - cuilCompletos.length}`)
  if (carreraAmbigua.size) console.log('Escalafón sin carrera única (codigo_registro queda NULL):', Object.fromEntries(carreraAmbigua))

  if (!apply) { console.log('Dry-run: no se escribió nada. Repetir con --apply para aplicar.'); return }

  await prisma.$transaction(async (tx) => {
    if (cuilCompletos.length) {
      const extra = Prisma.join(cuilCompletos.map((c) => Prisma.sql`(${c}, ${idSialDe.get(c) ?? null}, ${activoDe.get(c) ?? false})`))
      await tx.$executeRaw`
        INSERT INTO dim_personas (cuil, id_sial, apellido_nombre, fecha_nacimiento, sexo, telefono, mail_personal,
                                  mail_laboral, domicilio, localidad, provincia, antiguedad_desde, activo)
        SELECT x.cuil, x.id_sial, left(p.apellido_nombre, 200), p.fecha_nacimiento, left(p.sexo, 10), left(p.telefono, 20),
               left(p.mail_personal, 255), left(p.mail_laboral, 255), left(p.domicilio, 255), left(p.localidad, 150),
               left(p.provincia, 100), p.antiguedad_desde, x.activo
        FROM (VALUES ${extra}) AS x(cuil, id_sial, activo)
        JOIN personas p ON regexp_replace(p.cuil, '\\D', '', 'g') = x.cuil
        ON CONFLICT (cuil) DO NOTHING`
    }
    if (puestosNuevos.length) {
      await tx.$executeRaw`
        INSERT INTO dim_puestos (id_sial_rol, literal_puesto, especialidad, efector, situacion_revista,
                                 codigo_registro, puesto_desde, puesto_hasta, padron_exist)
        VALUES ${Prisma.join(puestosNuevos)}
        ON CONFLICT (id_sial_rol) DO NOTHING`
    }
    if (actividades.length) {
      await tx.$executeRaw`
        INSERT INTO dim_actividad_hechos (id_sial_rol, id_sial, cuil, codigo_cargo, situacion_revista,
                                          fecha_desde, fecha_hasta) -- es_actual es columna generada
        VALUES ${Prisma.join(actividades)}`
    }
  }, { timeout: 120_000 })
  console.log('Aplicado.')
}

main().catch((e) => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
