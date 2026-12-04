/**
 * Asigna cargo a las actividades ABIERTAS cuyo codigo_cargo es el número de la carrera ("37", "87"...)
 * en lugar de un código de cargo real. Para cada una crea un cargo nuevo en dim_cargos (Vigente + Ocupado)
 * con el código de su carrera (misma regla que transferencias: prefijoCodigoMsgc + siguienteCodigoCargoDim)
 * y apunta la actividad a ese cargo. Además borra las filas basura de dim_cargos cuyo código es un número
 * de carrera, si nada las referencia. Las actividades cerradas (historial) no se tocan.
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/asignar-cargos-actividades-sin-codigo.ts                     # DRY-RUN
 *   DATABASE_URL=... npx tsx scripts/asignar-cargos-actividades-sin-codigo.ts --apply --host=<parte del host>
 *
 * Dry-run: solo lectura, escribe la propuesta en .agents/backups/<fecha>_cargos_sin_codigo_propuesta.csv.
 * --apply: respaldo CSV de las actividades y de las filas basura, una transacción, controles al final.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Prisma, PrismaClient } from '@prisma/client'
import { prefijoCodigoMsgc } from '../src/shared/acronimoMsgc.js'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const HOST = args.find((a) => a.startsWith('--host='))?.slice('--host='.length)
const prisma = new PrismaClient()
const BACKUPS = fileURLToPath(new URL('../../../.agents/backups/', import.meta.url))
const FECHA = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '').replace(/^(\d{8})/, '$1T')

const CODIGO_CARRERA = '^[0-9]{1,3}$'

interface Fila {
  actividadId: number
  idSialRol: string
  cuil: string | null
  carrera: string
  efector: string | null
  literalPuesto: string | null
  especialidad: string | null
  jcat: string | null
}

function csv(filas: Record<string, unknown>[]): string {
  if (!filas.length) return ''
  const cols = Object.keys(filas[0]!)
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [cols.join(','), ...filas.map((f) => cols.map((c) => esc(f[c])).join(','))].join('\n') + '\n'
}

function nivelConduccion(literal: string | null): string | null {
  const l = (literal ?? '').toLowerCase()
  if (/^subdirector/.test(l)) return 'SDHOS'
  if (/^director/.test(l)) return 'DHOS'
  if (/^jefe (de )?unidad/.test(l)) return 'UNID'
  if (/^jefe (de )?divisi/.test(l)) return 'DIV'
  if (/^jefe (de )?departamento/.test(l)) return 'DEPT'
  if (/^jefe (de )?secci/.test(l)) return 'SECC'
  return null
}

function esGuardia(literal: string | null): boolean {
  return /guardia/i.test(literal ?? '')
}

async function main() {
  const url = process.env.DATABASE_URL ?? ''
  const host = /@([^/:?]+)/.exec(url)?.[1] ?? '(sin host)'
  console.log(`Cargos para actividades sin código (${APPLY ? 'APPLY' : 'dry-run'}) sobre ${host}`)
  if (APPLY && (!HOST || !host.includes(HOST))) {
    throw new Error('--apply exige --host=<parte del host> contenido en DATABASE_URL')
  }

  const filas = await prisma.$queryRaw<Fila[]>(Prisma.sql`
    SELECT a.id AS "actividadId", a.id_sial_rol AS "idSialRol", a.cuil, a.codigo_cargo AS carrera,
           pu.efector AS efector, pu.literal_puesto AS "literalPuesto", pu.especialidad, pu.jcat
    FROM dim_actividad_hechos a
    LEFT JOIN dim_puestos pu ON pu.id_sial_rol = a.id_sial_rol
    WHERE a.fecha_hasta IS NULL AND a.codigo_cargo ~ ${CODIGO_CARRERA}
    ORDER BY a.codigo_cargo, pu.efector, a.id_sial_rol`)

  // Siguiente número por prefijo, sobre la foto actual de dim_cargos.
  const maximos = new Map<string, number>()
  async function siguiente(prefijo: string): Promise<string> {
    if (!maximos.has(prefijo)) {
      const r = await prisma.$queryRaw<{ max: number | null }[]>(Prisma.sql`
        SELECT MAX(CAST(SUBSTRING(codigo_cargo FROM '([0-9]{5})$') AS INTEGER)) AS max
        FROM dim_cargos WHERE codigo_cargo ~ ${'^' + prefijo.replace(/-/g, '\\-') + '-[0-9]{5}$'}`)
      maximos.set(prefijo, r[0]?.max ?? 0)
    }
    const n = maximos.get(prefijo)! + 1
    maximos.set(prefijo, n)
    return `${prefijo}-${String(n).padStart(5, '0')}`
  }

  const tipos = await prisma.dimTiposCargos.findMany({ select: { id: true, nombre: true, codigoRegistro: true } })
  const esps = await prisma.dimEspecialidades.findMany({ select: { id: true, nombre: true, tipoCargoid: true } })
  const norm = (s: string | null | undefined) => String(s ?? '').trim().toLowerCase()

  const propuesta: Record<string, unknown>[] = []
  const sinRegla: Fila[] = []
  for (const f of filas) {
    // Conducción (director, subdirector, jefes): mismo criterio que los cargos existentes (CPH-D, CPH-J-POF/POU).
    const nivel = nivelConduccion(f.literalPuesto)
    const prefijo = prefijoCodigoMsgc({
      cr: f.carrera,
      literalPuesto: f.literalPuesto ?? '',
      plantaGuardia: esGuardia(f.literalPuesto) ? 'GUARDIA' : 'Planta',
      nivelConduccion: nivel,
      tieneLineaArbol: nivel !== null,
    })
    if (!prefijo || !f.efector) { sinRegla.push(f); continue }
    const codigo = await siguiente(prefijo)
    const tipo = tipos.find((t) => t.codigoRegistro === f.carrera && norm(t.nombre) === norm(f.literalPuesto)) ?? null
    const esp = tipo && f.especialidad
      ? esps.find((e) => e.tipoCargoid === tipo.id && norm(e.nombre) === norm(f.especialidad)) ?? null
      : null
    propuesta.push({
      actividad_id: f.actividadId, id_sial_rol: f.idSialRol, cuil: f.cuil, carrera: f.carrera,
      efector: f.efector, puesto: f.literalPuesto, especialidad: f.especialidad, jcat: f.jcat,
      codigo_nuevo: codigo, modalidad: /^(R-)?CPH-G-/.test(codigo) ? 'POU' : 'POF',
      tipo_cargo_id: tipo?.id ?? '', especialidad_id: esp?.id ?? '',
      conduccion: /director|jefe|subgerente|gerente/i.test(f.literalPuesto ?? '') ? 'revisar' : '',
    })
  }

  const basura = await prisma.$queryRaw<{ codigo_cargo: string; refs: number }[]>(Prisma.sql`
    SELECT c.codigo_cargo,
      ((SELECT count(*) FROM dim_concurso x WHERE x.codigo_cargo = c.codigo_cargo)
       + (SELECT count(*) FROM dim_incidencias x WHERE x.codigo_cargo = c.codigo_cargo)
       + (SELECT count(*) FROM dim_cargos_reparticion x WHERE x.codigo_cargo = c.codigo_cargo)
       + (SELECT count(*) FROM dim_etiquetas_cargo x WHERE x.codigo_cargo = c.codigo_cargo)
       + (SELECT count(*) FROM dim_cargos x WHERE x.cargo_retenido_codigo = c.codigo_cargo OR x.cargo_base_codigo = c.codigo_cargo)
      )::int AS refs
    FROM dim_cargos c WHERE c.codigo_cargo ~ ${CODIGO_CARRERA}`)

  mkdirSync(BACKUPS, { recursive: true })
  writeFileSync(`${BACKUPS}${FECHA}_cargos_sin_codigo_propuesta.csv`, csv(propuesta))
  const porPrefijo = new Map<string, number>()
  for (const p of propuesta) {
    const pre = String(p.codigo_nuevo).replace(/-\d{5}$/, '')
    porPrefijo.set(pre, (porPrefijo.get(pre) ?? 0) + 1)
  }
  console.log(`Actividades abiertas sin código: ${filas.length}. Con cargo propuesto: ${propuesta.length}. Sin regla o sin efector: ${sinRegla.length}`)
  for (const [pre, n] of [...porPrefijo].sort()) console.log(`  ${pre}: ${n}`)
  for (const f of sinRegla) console.log(`  sin regla: ${f.idSialRol} carrera ${f.carrera} ${f.literalPuesto ?? ''} efector ${f.efector ?? '-'}`)
  console.log(`Para revisar (conducción): ${propuesta.filter((p) => p.conduccion).length}`)
  console.log(`Filas basura en dim_cargos: ${basura.map((b) => `${b.codigo_cargo}(refs ${b.refs})`).join(', ')}`)
  console.log(`Propuesta: ${BACKUPS}${FECHA}_cargos_sin_codigo_propuesta.csv`)
  if (!APPLY) { console.log('DRY-RUN: no se escribió nada.'); return }

  // Respaldo
  const actsAntes = await prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
    SELECT * FROM dim_actividad_hechos WHERE fecha_hasta IS NULL AND codigo_cargo ~ ${CODIGO_CARRERA}`)
  const basuraFilas = await prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
    SELECT * FROM dim_cargos WHERE codigo_cargo ~ ${CODIGO_CARRERA}`)
  writeFileSync(`${BACKUPS}${FECHA}_cargos_sin_codigo_actividades_antes.csv`, csv(actsAntes))
  writeFileSync(`${BACKUPS}${FECHA}_cargos_basura_antes.csv`, csv(basuraFilas))

  await prisma.$transaction(async (tx) => {
    for (const p of propuesta) {
      await tx.dimCargos.create({
        data: {
          codigoCargo: String(p.codigo_nuevo),
          codigoRegistro: String(p.carrera),
          efector: String(p.efector),
          modalidad: String(p.modalidad),
          estado: 'Vigente',
          subEstado: 'Ocupado',
          literalPuestoLegacy: (p.puesto as string | null) ?? null,
          especialidadLegacy: (p.especialidad as string | null) ?? null,
          tipoCargoid: p.tipo_cargo_id === '' ? null : Number(p.tipo_cargo_id),
          especialidadId: p.especialidad_id === '' ? null : Number(p.especialidad_id),
        },
      })
      const r = await tx.dimActividadHechos.updateMany({
        where: { id: Number(p.actividad_id), fechaHasta: null, codigoCargo: String(p.carrera) },
        data: { codigoCargo: String(p.codigo_nuevo) },
      })
      if (r.count !== 1) throw new Error(`La actividad ${String(p.actividad_id)} cambió desde el dry-run`)
    }
    const borrables = basura.filter((b) => b.refs === 0).map((b) => b.codigo_cargo)
    const quedanUsos = await tx.dimActividadHechos.count({ where: { codigoCargo: { in: borrables } } })
    // Las actividades cerradas del historial pueden tener el número de carrera: esas filas se borran solo si nadie las usa.
    const borrarAhora = quedanUsos === 0 ? borrables : []
    if (borrarAhora.length) await tx.dimCargos.deleteMany({ where: { codigoCargo: { in: borrarAhora } } })
    console.log(`Filas basura borradas: ${borrarAhora.length ? borrarAhora.join(', ') : 'ninguna (las usa el historial)'}`)
    const pendientes = await tx.dimActividadHechos.count({
      where: { fechaHasta: null, codigoCargo: { in: [...new Set(filas.map((f) => f.carrera))] } },
    })
    if (pendientes !== sinRegla.length) throw new Error(`Control: quedan ${pendientes} actividades abiertas sin código (esperadas ${sinRegla.length})`)
  }, { timeout: 120_000 })
  console.log('APPLY terminado.')
}

main().catch((e) => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
