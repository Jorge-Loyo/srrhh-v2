/**
 * Cargos para las bajas por jubilación que quedaron sin código de cargo, para poder usar esa baja
 * en un concurso (Alta por Baja). Solo carreras gestionables (dim_gestionables activo).
 *
 * Para cada puesto con motivo de baja "jubilacion…" cuya última actividad no tiene código de cargo:
 *   1. Si ya hay un concurso por esa baja (dim_concurso.id_sial_rol_baja) con código de cargo que existe
 *      en dim_cargos: la actividad apunta a ese cargo (no se crea nada).
 *   2. Si no, el código sale del mapeo MSGC (dim_mapeo_cargo, el cargo base si hay jefatura y base)
 *      o del formato de la carrera (prefijoCodigoMsgc + siguiente número libre).
 *      Se crea el cargo en dim_cargos con estado "En validación" y sub_estado "Vacante".
 *      Si había un concurso por esa baja sin código de cargo, se le completa el código.
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/asignar-cargos-jubilaciones.ts                      # DRY-RUN
 *   DATABASE_URL=... npx tsx scripts/asignar-cargos-jubilaciones.ts --apply --host=<parte del host>
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Prisma, PrismaClient } from '@prisma/client'
import { prefijoCodigoMsgc } from '../src/shared/acronimoMsgc.js'
import { esCargoNoConcursable } from '../src/dominio/jefaturaBase.js'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const HOST = args.find((a) => a.startsWith('--host='))?.slice('--host='.length)
const prisma = new PrismaClient()
// Decisión de Jorge (2026-12-04): solo las jubilaciones de 2026 y solo lo que gestionamos (sin EG ni jefaturas designadas).
const DESDE = '2026-01-01'
const BACKUPS = fileURLToPath(new URL('../../../.agents/backups/', import.meta.url))
const FECHA = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', 'T')

interface Fila {
  actividadId: number
  idSialRol: string
  cuil: string | null
  carrera: string
  efector: string | null
  literalPuesto: string | null
  especialidad: string | null
  fechaBaja: Date | null
  docBaja: string | null
  concursoId: string | null
  concursoCodigo: string | null
  concursoCodigoExiste: boolean
  codigoMapeo: string | null
  mapeoExiste: boolean
}

function csv(filas: Record<string, unknown>[]): string {
  if (!filas.length) return ''
  const cols = Object.keys(filas[0]!)
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)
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

async function main() {
  const url = process.env.DATABASE_URL ?? ''
  const host = /@([^/:?]+)/.exec(url)?.[1] ?? '(sin host)'
  console.log(`Cargos para jubilaciones sin código (${APPLY ? 'APPLY' : 'dry-run'}) sobre ${host}`)
  if (APPLY && (!HOST || !host.includes(HOST))) throw new Error('--apply exige --host=<parte del host> contenido en DATABASE_URL')

  const filas = await prisma.$queryRaw<Fila[]>(Prisma.sql`
    WITH ult AS (
      SELECT DISTINCT ON (a.id_sial_rol) a.id, a.id_sial_rol, a.cuil, a.codigo_cargo, a.fecha_hasta
      FROM dim_actividad_hechos a ORDER BY a.id_sial_rol, a.fecha_hasta DESC NULLS FIRST, a.id DESC
    )
    SELECT u.id AS "actividadId", u.id_sial_rol AS "idSialRol", u.cuil, pu.codigo_registro AS carrera,
           pu.efector, pu.literal_puesto AS "literalPuesto", pu.especialidad,
           coalesce(u.fecha_hasta, pu.puesto_hasta) AS "fechaBaja", pu.doc_resp_baja AS "docBaja",
           k.id AS "concursoId", k.codigo_cargo AS "concursoCodigo",
           (k.codigo_cargo IS NOT NULL AND EXISTS (SELECT 1 FROM dim_cargos c WHERE c.codigo_cargo = k.codigo_cargo)) AS "concursoCodigoExiste",
           m.codigo_cargo AS "codigoMapeo",
           (m.codigo_cargo IS NOT NULL AND EXISTS (SELECT 1 FROM dim_cargos c WHERE c.codigo_cargo = m.codigo_cargo)) AS "mapeoExiste"
    FROM ult u
    JOIN dim_puestos pu ON pu.id_sial_rol = u.id_sial_rol
    JOIN dim_gestionables g ON g.codigo_registro = pu.codigo_registro AND g.activo
    LEFT JOIN LATERAL (
      SELECT id, codigo_cargo FROM dim_concurso k WHERE k.id_sial_rol_baja = u.id_sial_rol
      ORDER BY (k.codigo_cargo IS NULL), k.created_at DESC LIMIT 1) k ON true
    LEFT JOIN LATERAL (
      SELECT codigo_cargo FROM dim_mapeo_cargo m WHERE m.id_sial_rol = u.id_sial_rol
      ORDER BY (m.codigo_cargo ~ '-J-'), m.codigo_cargo LIMIT 1) m ON true
    WHERE pu.motivo_baja ILIKE '%jubil%' AND u.codigo_cargo IS NULL AND u.fecha_hasta IS NOT NULL
      AND coalesce(u.fecha_hasta, pu.puesto_hasta) >= ${DESDE}::date
    ORDER BY pu.codigo_registro, pu.efector, u.id_sial_rol`)

  const maximos = new Map<string, number>()
  const reservados = new Set<string>()
  async function siguiente(prefijo: string): Promise<string> {
    if (!maximos.has(prefijo)) {
      const r = await prisma.$queryRaw<{ max: number | null }[]>(Prisma.sql`
        SELECT MAX(CAST(SUBSTRING(codigo_cargo FROM '([0-9]{5})$') AS INTEGER)) AS max
        FROM dim_cargos WHERE codigo_cargo ~ ${'^' + prefijo.replace(/-/g, '\\-') + '-[0-9]{5}$'}`)
      maximos.set(prefijo, Number(r[0]?.max ?? 0))
    }
    const n = maximos.get(prefijo)! + 1
    maximos.set(prefijo, n)
    return `${prefijo}-${String(n).padStart(5, '0')}`
  }

  const tipos = await prisma.dimTiposCargos.findMany({ select: { id: true, nombre: true, codigoRegistro: true } })
  const esps = await prisma.dimEspecialidades.findMany({ select: { id: true, nombre: true, tipoCargoid: true } })
  const norm = (s: string | null | undefined) => String(s ?? '').trim().toLowerCase()

  const plan: Record<string, unknown>[] = []
  const sinRegla: Fila[] = []
  const excluidos: Record<string, unknown>[] = []
  for (const f of filas) {
    let accion: string
    let codigo: string | null = null
    if (f.concursoCodigo && f.concursoCodigoExiste) {
      accion = 'vincular al cargo del concurso'
      codigo = f.concursoCodigo
    } else if (f.codigoMapeo && f.mapeoExiste) {
      accion = 'vincular al cargo del mapeo (ya existe)'
      codigo = f.codigoMapeo
    } else if (f.codigoMapeo && !reservados.has(f.codigoMapeo)) {
      accion = 'crear cargo con código del mapeo'
      codigo = f.codigoMapeo
    } else {
      const nivel = nivelConduccion(f.literalPuesto)
      const prefijo = prefijoCodigoMsgc({
        cr: f.carrera,
        literalPuesto: f.literalPuesto ?? '',
        plantaGuardia: /guardia/i.test(f.literalPuesto ?? '') ? 'GUARDIA' : 'Planta',
        nivelConduccion: nivel,
        tieneLineaArbol: nivel !== null,
      })
      if (!prefijo || !f.efector) { sinRegla.push(f); continue }
      accion = 'crear cargo nuevo'
      codigo = await siguiente(prefijo)
    }
    // EG y jefaturas designadas (ENF-J, TEC-J, SGAII-J, EG-J) no las gestionamos: no se crea ni vincula cargo.
    if (esCargoNoConcursable(codigo)) {
      if (accion.startsWith('crear') && !f.codigoMapeo) maximos.set(codigo.replace(/-\d{5}$/, ''), maximos.get(codigo.replace(/-\d{5}$/, ''))! - 1)
      excluidos.push({ id_sial_rol: f.idSialRol, carrera: f.carrera, puesto: f.literalPuesto, codigo })
      continue
    }
    reservados.add(codigo)
    const tipo = tipos.find((t) => t.codigoRegistro === f.carrera && norm(t.nombre) === norm(f.literalPuesto)) ?? null
    const esp = tipo && f.especialidad ? esps.find((e) => e.tipoCargoid === tipo.id && norm(e.nombre) === norm(f.especialidad)) ?? null : null
    plan.push({
      actividad_id: f.actividadId, id_sial_rol: f.idSialRol, cuil: f.cuil, carrera: f.carrera, efector: f.efector,
      puesto: f.literalPuesto, especialidad: f.especialidad, fecha_baja: f.fechaBaja, doc_baja: f.docBaja,
      accion, codigo, modalidad: /^(R-)?CPH-G-/.test(codigo) ? 'POU' : 'POF',
      concurso_id: f.concursoId ?? '',
      // Concurso por esta baja sin código, o con un código que no existe en dim_cargos: pasa al cargo asignado.
      completa_concurso: f.concursoId && (!f.concursoCodigo || !f.concursoCodigoExiste) ? 'si' : '',
      codigo_concurso_antes: f.concursoCodigo ?? '',
      tipo_cargo_id: tipo?.id ?? '', especialidad_id: esp?.id ?? '',
    })
  }

  mkdirSync(BACKUPS, { recursive: true })
  const propuestaPath = `${BACKUPS}${FECHA}_jubilaciones_cargos_propuesta.csv`
  writeFileSync(propuestaPath, csv(plan))
  const porAccion = new Map<string, number>()
  const porPrefijo = new Map<string, number>()
  for (const p of plan) {
    porAccion.set(String(p.accion), (porAccion.get(String(p.accion)) ?? 0) + 1)
    if (String(p.accion).startsWith('crear')) {
      const pre = String(p.codigo).replace(/-\d{5}$/, '')
      porPrefijo.set(pre, (porPrefijo.get(pre) ?? 0) + 1)
    }
  }
  console.log(`Jubilaciones sin código (gestionables): ${filas.length}. Con plan: ${plan.length}. Sin regla: ${sinRegla.length}`)
  for (const [a, n] of porAccion) console.log(`  ${a}: ${n}`)
  console.log('Cargos a crear por prefijo:')
  for (const [pre, n] of [...porPrefijo].sort()) console.log(`  ${pre}: ${n}`)
  console.log(`Concursos a los que se completa o corrige el código: ${plan.filter((p) => p.completa_concurso).length}`)
  console.log(`Excluidos (EG o jefatura designada): ${excluidos.length}`)
  for (const f of sinRegla.slice(0, 10)) console.log(`  sin regla: ${f.idSialRol} carrera ${f.carrera} ${f.literalPuesto ?? ''}`)
  console.log(`Propuesta: ${propuestaPath}`)
  if (!APPLY) { console.log('DRY-RUN: no se escribió nada.'); return }

  const ids = plan.map((p) => Number(p.actividad_id))
  const actsAntes = await prisma.dimActividadHechos.findMany({ where: { id: { in: ids } } })
  writeFileSync(`${BACKUPS}${FECHA}_jubilaciones_actividades_antes.csv`, csv(actsAntes as unknown as Record<string, unknown>[]))
  const concIds = plan.filter((p) => p.completa_concurso).map((p) => String(p.concurso_id))
  const concAntes = await prisma.dimConcurso.findMany({ where: { id: { in: concIds } } })
  writeFileSync(`${BACKUPS}${FECHA}_jubilaciones_concursos_antes.csv`, csv(concAntes as unknown as Record<string, unknown>[]))

  await prisma.$transaction(async (tx) => {
    const crear = plan.filter((p) => String(p.accion).startsWith('crear'))
    for (let i = 0; i < crear.length; i += 200) {
      await tx.dimCargos.createMany({
        data: crear.slice(i, i + 200).map((p) => ({
          codigoCargo: String(p.codigo),
          codigoRegistro: String(p.carrera),
          efector: String(p.efector),
          modalidad: String(p.modalidad),
          estado: 'En validación',
          subEstado: 'Vacante',
          literalPuestoLegacy: (p.puesto as string | null) ?? null,
          especialidadLegacy: (p.especialidad as string | null) ?? null,
          tipoCargoid: p.tipo_cargo_id === '' ? null : Number(p.tipo_cargo_id),
          especialidadId: p.especialidad_id === '' ? null : Number(p.especialidad_id),
        })),
      })
    }
    for (const p of plan) {
      const r = await tx.dimActividadHechos.updateMany({
        where: { id: Number(p.actividad_id), codigoCargo: null },
        data: { codigoCargo: String(p.codigo) },
      })
      if (r.count !== 1) throw new Error(`La actividad ${String(p.actividad_id)} cambió desde el dry-run`)
      if (p.completa_concurso) {
        const antes = p.codigo_concurso_antes ? String(p.codigo_concurso_antes) : null
        await tx.dimConcurso.updateMany({ where: { id: String(p.concurso_id), codigoCargo: antes }, data: { codigoCargo: String(p.codigo) } })
      }
    }
    const dobles = await tx.$queryRaw<{ n: number }[]>(Prisma.sql`
      SELECT count(*)::int AS n FROM (SELECT codigo_cargo FROM dim_actividad_hechos
        WHERE fecha_hasta IS NULL AND codigo_cargo IS NOT NULL GROUP BY 1 HAVING count(DISTINCT cuil) > 1) x`)
    if ((dobles[0]?.n ?? 0) > 0) throw new Error(`Control: ${dobles[0]!.n} cargos con dos ocupantes abiertos`)
  }, { timeout: 300_000 })
  console.log('APPLY terminado.')
}

main().catch((e) => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
