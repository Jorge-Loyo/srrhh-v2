/**
 * Normalización de concursos activos (decisión de Jorge, 12/2026). Solo hacia adelante: no toca concursos
 * finalizados ni suspendidos, ni reconstruye retenciones pasadas.
 *
 * 1. Retenciones: por cada puesto vigente en "Retención de cargo" (dim_puestos, sin baja semanal) con cargo
 *    abierto en dim_actividad_hechos, debe existir el R-<cargo> (Vigente/Vacante, copia del cargo retenido).
 * 2. Concursos abiertos sobre un cargo ocupado por otra persona: se compara por la PERSONA de la baja
 *    (id_sial_rol_baja), no por códigos de Excel.
 *    A. el rol de la baja no tiene cargo → cargo nuevo en su hospital (regla de prefijos MSGC).
 *    B. el rol de la baja tiene el MISMO código que el ocupante actual (código compartido) → el código queda
 *       para el ocupante; la persona de la baja recibe un cargo nuevo en su hospital (sus actividades cerradas
 *       y su mapeo pasan al código nuevo).
 *    C. el rol de la baja tiene otro cargo, libre y sin concurso abierto → el concurso pasa a ese cargo.
 *    Si el rol de la baja está en retención de cargo → el concurso va al R- de su cargo.
 *    Sin rol de baja → no se toca (se informa).
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/normalizar-concursos-activos.ts             # dry-run (informe, no escribe)
 *   DATABASE_URL=... npx tsx scripts/normalizar-concursos-activos.ts --apply     # respaldo CSV + una transacción
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Prisma, PrismaClient } from '@prisma/client'
import { prefijoPropuesta } from '../src/modules/actualizadores/concursos/cargoBaja.js'
import { crearCatalogos } from '../src/modules/actualizadores/catalogos.js'
import { siguienteCodigoCargoDim } from '../src/shared/codigoCargoDim.js'

const apply = process.argv.includes('--apply')
const prisma = new PrismaClient()
const DIR = fileURLToPath(new URL('../../../.agents/backups/', import.meta.url))
const STAMP = new Date().toISOString().slice(0, 19).replace(/:/g, '')
const ABIERTO = Prisma.sql`c.estado NOT IN ('finalizado','suspendido')`

function csv(filas: Record<string, unknown>[]): string {
  if (!filas.length) return ''
  const cols = Object.keys(filas[0])
  const esc = (v: unknown) => {
    const s = v == null ? '' : v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [cols.join(','), ...filas.map((f) => cols.map((c) => esc(f[c])).join(','))].join('\n')
}

type Tx = Prisma.TransactionClient

async function retencionesSinR(tx: Tx) {
  return tx.$queryRaw<{ rol: string; cargo: string }[]>`
    SELECT DISTINCT ON (a.codigo_cargo) p.id_sial_rol AS rol, a.codigo_cargo AS cargo
    FROM dim_puestos p
    JOIN dim_actividad_hechos a ON a.id_sial_rol = p.id_sial_rol AND a.fecha_hasta IS NULL AND a.codigo_cargo IS NOT NULL
    JOIN dim_cargos g ON g.codigo_cargo = a.codigo_cargo
    WHERE lower(unaccent(trim(p.situacion_revista))) = 'retencion de cargo' AND p.bajas_exist IS NULL
      AND a.codigo_cargo NOT LIKE 'R-%'
      AND NOT EXISTS (SELECT 1 FROM dim_cargos r WHERE r.codigo_cargo = 'R-' || a.codigo_cargo)
    ORDER BY a.codigo_cargo, p.id_sial_rol`
}

interface Conc {
  id: string; tipo: string; codigo_cargo: string; efector: string | null; rol: string | null; ee_baja: string | null
  ocupante: string | null
}

async function concursosSobreOcupado(tx: Tx) {
  return tx.$queryRaw<Conc[]>`
    SELECT c.id, c.tipo::text AS tipo, c.codigo_cargo, c.efector, c.id_sial_rol_baja AS rol, c.ee_baja,
      (SELECT min(a.id_sial_rol) FROM dim_actividad_hechos a
        WHERE a.codigo_cargo = c.codigo_cargo AND a.fecha_hasta IS NULL AND a.id_sial_rol IS DISTINCT FROM c.id_sial_rol_baja) AS ocupante
    FROM dim_concurso c
    WHERE ${ABIERTO} AND c.codigo_cargo IS NOT NULL AND c.codigo_cargo NOT LIKE 'R-%'
      AND EXISTS (SELECT 1 FROM dim_actividad_hechos a WHERE a.codigo_cargo = c.codigo_cargo AND a.fecha_hasta IS NULL
                  AND a.id_sial_rol IS DISTINCT FROM c.id_sial_rol_baja)`
}

async function main() {
  mkdirSync(DIR, { recursive: true })
  const [tipos, esp] = await Promise.all([
    prisma.dimTiposCargos.findMany({ select: { id: true, codigoRegistro: true, nombre: true } }),
    prisma.dimEspecialidades.findMany({ select: { id: true, tipoCargoid: true, nombre: true } }),
  ])
  const catalogos = crearCatalogos(tipos as any, esp as any)
  const informe: Record<string, unknown>[] = []
  const resumen: Record<string, number> = {}
  const sumar = (k: string) => { resumen[k] = (resumen[k] ?? 0) + 1 }

  await prisma.$transaction(async (tx) => {
    if (apply) {
      // Respaldo de lo que se puede tocar (antes de escribir).
      const conc = await tx.$queryRaw<any[]>`SELECT c.* FROM dim_concurso c WHERE ${ABIERTO}`
      writeFileSync(`${DIR}${STAMP}_normalizar_concursos_antes_dim_concurso.csv`, csv(conc))
      const map = await tx.$queryRaw<any[]>`SELECT * FROM dim_mapeo_cargo`
      writeFileSync(`${DIR}${STAMP}_normalizar_concursos_antes_dim_mapeo_cargo.csv`, csv(map))
    }

    // ── 1. R- por cada retención vigente ──
    const ret = await retencionesSinR(tx)
    for (const r of ret) {
      informe.push({ paso: 'R-', concurso: null, rol: r.rol, cargo_antes: r.cargo, cargo_despues: `R-${r.cargo}`, detalle: 'retención sin R-' })
      sumar('r_creados')
    }
    if (apply && ret.length) {
      const codigos = ret.map((r) => r.cargo)
      await tx.$executeRaw`
        INSERT INTO dim_cargos (codigo_cargo, codigo_registro, tipo_cargo_id, especialidad_id, efector, modalidad,
          jornada_enfermeria, literal_puesto, especialidad_cargo, estado, sub_estado, tipo_origen, cargo_retenido_codigo, cargo_base_codigo)
        SELECT 'R-' || g.codigo_cargo, g.codigo_registro, g.tipo_cargo_id, g.especialidad_id, g.efector, g.modalidad,
          g.jornada_enfermeria, g.literal_puesto, g.especialidad_cargo, 'Vigente', 'Vacante', 'R', g.codigo_cargo,
          COALESCE(g.cargo_base_codigo, g.codigo_cargo)
        FROM dim_cargos g WHERE g.codigo_cargo = ANY(${codigos})
        ON CONFLICT (codigo_cargo) DO NOTHING`
    }

    // ── 2. Concursos abiertos sobre cargo ocupado por otra persona ──
    const concursos = await concursosSobreOcupado(tx)
    const roles = [...new Set(concursos.map((c) => c.rol).filter((x): x is string => !!x))]
    const puestos = new Map((await tx.dimPuestos.findMany({
      where: { idSialRol: { in: roles } },
      select: { idSialRol: true, literalPuesto: true, especialidad: true, codigoRegistro: true, hospitalSigla: true, situacionRevista: true },
    })).map((p) => [p.idSialRol, p]))
    const actividades = await tx.dimActividadHechos.findMany({
      where: { idSialRol: { in: roles } },
      select: { idSialRol: true, codigoCargo: true, fechaHasta: true },
      orderBy: [{ fechaHasta: { sort: 'desc', nulls: 'first' } }, { fechaDesde: 'desc' }],
    })
    const cargoDeRol = new Map<string, string | null>()
    for (const a of actividades) {
      if (!cargoDeRol.has(a.idSialRol) || (!cargoDeRol.get(a.idSialRol) && a.codigoCargo)) cargoDeRol.set(a.idSialRol, a.codigoCargo ?? null)
    }
    const mapeos = await tx.dimMapeoCargo.findMany({ where: { idSialRol: { in: roles } }, select: { idSialRol: true, codigoCargo: true } })
    for (const m of mapeos) if (m.idSialRol && !cargoDeRol.get(m.idSialRol)) cargoDeRol.set(m.idSialRol, m.codigoCargo)
    const usados = new Set<string>()

    const registrar = (c: Conc, caso: string, despues: string | null, detalle: string) => {
      informe.push({ paso: caso, concurso: c.id, tipo: c.tipo, rol: c.rol, cargo_antes: c.codigo_cargo, cargo_despues: despues, ocupante: c.ocupante, detalle })
      sumar(caso)
    }
    const moverConcurso = async (c: Conc, codigo: string) => {
      const g = await tx.dimCargos.findUnique({ where: { codigoCargo: codigo }, select: { efector: true, tipoCargoid: true, especialidadId: true } })
      await tx.dimConcurso.update({
        where: { id: c.id },
        data: {
          codigoCargo: codigo, codigoCargoMapeo: codigo,
          ...(g?.efector ? { efector: g.efector } : {}),
          ...(g?.tipoCargoid ? { tipoCargoid: g.tipoCargoid } : {}),
          ...(g?.especialidadId ? { especialidadId: g.especialidadId } : {}),
          updatedAt: new Date(),
        },
      })
    }
    const crearCargoPersona = async (c: Conc): Promise<string | null> => {
      const p = puestos.get(c.rol!)
      const cr = p?.codigoRegistro ?? (c.tipo === 'ceetps' ? '87' : '37')
      const prefijo = prefijoPropuesta(cr, p?.literalPuesto ?? null, p?.especialidad ?? null)
      if (!prefijo || !p?.hospitalSigla) return null
      if (!apply) return `${prefijo}-?????`
      const codigo = await siguienteCodigoCargoDim(prefijo, tx)
      const tipoCargoid = p.literalPuesto ? catalogos.resolverTipoCargoId(cr, p.literalPuesto) : null
      await tx.dimCargos.create({
        data: {
          codigoCargo: codigo, codigoRegistro: cr, tipoCargoid,
          especialidadId: tipoCargoid ? catalogos.resolverEspecialidadId(tipoCargoid, p.especialidad) : null,
          efector: p.hospitalSigla.toUpperCase(), estado: 'Vigente', subEstado: 'Vacante',
          literalPuestoLegacy: p.literalPuesto?.slice(0, 150) ?? null, especialidadLegacy: p.especialidad ?? null,
        },
      })
      return codigo
    }

    for (const c of concursos) {
      if (!c.rol) { registrar(c, 'sin_rol', null, 'Sin rol de baja: no hay persona para comparar'); continue }
      const p = puestos.get(c.rol)
      const cargoRol = cargoDeRol.get(c.rol) ?? null
      const enRetencion = (p?.situacionRevista ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() === 'retencion de cargo'
      if (enRetencion && cargoRol && cargoRol !== c.codigo_cargo) {
        const r = `R-${cargoRol}`
        const existe = await tx.dimCargos.findUnique({ where: { codigoCargo: r }, select: { codigoCargo: true } })
        if (!existe && !informe.some((i) => i.cargo_despues === r && i.paso === 'R-')) { registrar(c, 'revisar', null, `Retención: no existe ${r}`); continue }
        if (usados.has(r)) { registrar(c, 'revisar', null, `Retención: ${r} ya tomado por otro concurso`); continue }
        usados.add(r)
        if (apply) await moverConcurso(c, r)
        registrar(c, 'retencion', r, 'Rol de la baja en retención de cargo')
        continue
      }
      if (!cargoRol || cargoRol === c.codigo_cargo) {
        // A (sin cargo) o B (código compartido con el ocupante): cargo nuevo para la persona de la baja.
        const caso = cargoRol ? 'B_codigo_compartido' : 'A_rol_sin_cargo'
        const nuevo = await crearCargoPersona(c)
        if (!nuevo) { registrar(c, 'revisar', null, 'Sin regla de prefijo o sin hospital del puesto'); continue }
        if (apply) {
          await moverConcurso(c, nuevo)
          if (cargoRol) {
            await tx.dimActividadHechos.updateMany({ where: { idSialRol: c.rol, codigoCargo: cargoRol, fechaHasta: { not: null } }, data: { codigoCargo: nuevo } })
            await tx.dimMapeoCargo.updateMany({ where: { idSialRol: c.rol, codigoCargo: cargoRol }, data: { codigoCargo: nuevo } })
          } else {
            await tx.dimActividadHechos.updateMany({ where: { idSialRol: c.rol, codigoCargo: null, fechaHasta: { not: null } }, data: { codigoCargo: nuevo } })
          }
          const yaMapeo = await tx.dimMapeoCargo.findFirst({ where: { idSialRol: c.rol, codigoCargo: nuevo }, select: { id: true } })
          if (!yaMapeo) {
            await tx.dimMapeoCargo.create({ data: { codigoCargo: nuevo, idSialRol: c.rol, expediente: c.ee_baja?.slice(0, 150) ?? null, fuente: 'normalizacion_concursos' } })
          }
        }
        registrar(c, caso, nuevo, `Cargo nuevo en ${p?.hospitalSigla ?? '?'} para la persona de la baja`)
        continue
      }
      // C: el rol de la baja tiene otro cargo.
      if (/-J-/.test(cargoRol)) { registrar(c, 'revisar', cargoRol, 'El cargo del rol de la baja es una jefatura: revisar a mano'); continue }
      const ocupado = await tx.dimActividadHechos.findFirst({ where: { codigoCargo: cargoRol, fechaHasta: null, NOT: { idSialRol: c.rol } }, select: { id: true } })
      const otroConc = await tx.dimConcurso.findFirst({ where: { codigoCargo: cargoRol, estado: { notIn: ['finalizado', 'suspendido'] } as any, NOT: { id: c.id } }, select: { id: true } })
      if (ocupado || otroConc || usados.has(cargoRol)) {
        registrar(c, 'revisar', cargoRol, ocupado ? 'El cargo del rol de la baja está ocupado' : 'El cargo del rol de la baja ya tiene concurso abierto')
        continue
      }
      usados.add(cargoRol)
      if (apply) await moverConcurso(c, cargoRol)
      registrar(c, 'C_cargo_del_rol', cargoRol, 'El concurso pasa al cargo de la persona de la baja')
    }

    if (apply) {
      // Control: ningún concurso abierto movido queda sobre un cargo ocupado por otra persona.
      const movidos = informe.filter((i) => i.concurso && i.cargo_despues && i.paso !== 'revisar' && i.paso !== 'sin_rol').map((i) => i.concurso as string)
      const malos = await tx.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) n FROM dim_concurso c WHERE c.id = ANY(${movidos}::uuid[])
          AND EXISTS (SELECT 1 FROM dim_actividad_hechos a WHERE a.codigo_cargo = c.codigo_cargo AND a.fecha_hasta IS NULL
                      AND a.id_sial_rol IS DISTINCT FROM c.id_sial_rol_baja)`
      if (Number(malos[0].n) > 0) throw new Error(`Control falló: ${malos[0].n} concursos movidos siguen sobre cargo ocupado`)
    }
  }, { timeout: 600_000, maxWait: 20_000 })

  const nombre = `${DIR}${STAMP}_normalizar_concursos_${apply ? 'apply' : 'dryrun'}.csv`
  writeFileSync(nombre, csv(informe))
  console.log(JSON.stringify({ modo: apply ? 'apply' : 'dry-run', resumen, informe: nombre }, null, 2))
}

main().catch((e) => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
