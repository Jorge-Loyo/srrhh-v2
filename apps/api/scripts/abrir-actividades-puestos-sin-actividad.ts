/**
 * Abre una actividad para los puestos del Ãºltimo padrÃ³n (dim_puestos.padron_exist mÃ¡ximo) sin ninguna actividad o con solo actividades cerradas el mismo dÃ­a, con la misma regla
 * que el procesador de carga semanal (procesadores/actividades-faltantes.ts): cÃ³digo de su Ãºltima actividad,
 * si no el del mapeo MSGC, si no vacÃ­o (con incidencia si es gestionable). Nunca el nÃºmero de carrera.
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/abrir-actividades-puestos-sin-actividad.ts                     # DRY-RUN
 *   DATABASE_URL=... npx tsx scripts/abrir-actividades-puestos-sin-actividad.ts --apply --host=<parte del host>
 *
 * Dry-run: solo lectura; escribe el informe en .agents/tasks/dim-wizard-etapa1/informe_dryrun_117.md.
 * --apply: respaldo CSV de lo que se va a crear, una transacciÃ³n, control final.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Prisma, PrismaClient } from '@prisma/client'
import {
  abrirActividadesFaltantes, clasificarSinAbierta, crearIncidenciasFaltantes, justificarPuestos, planificarActividadesFaltantes,
  type PuestoEnPadron, type PuestoSinJustificar,
} from '../src/modules/carga-semanal/procesadores/actividades-faltantes.js'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const HOST = args.find((a) => a.startsWith('--host='))?.slice('--host='.length)
const prisma = new PrismaClient()
const RAIZ = fileURLToPath(new URL('../../../', import.meta.url))
const BACKUPS = `${RAIZ}.agents/backups/`
const INFORME = `${RAIZ}.agents/tasks/dim-wizard-etapa1/informe_dryrun_117.md`
const FECHA = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '').replace(/^(\d{8})/, '$1T')

function csv(filas: Record<string, unknown>[]): string {
  if (!filas.length) return ''
  const cols = Object.keys(filas[0]!)
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [cols.join(','), ...filas.map((f) => cols.map((c) => esc(f[c])).join(','))].join('\n') + '\n'
}

async function main() {
  const url = process.env.DATABASE_URL ?? ''
  const host = /@([^/:?]+)/.exec(url)?.[1] ?? '(sin host)'
  console.log(`Actividades para puestos sin actividad abierta (${APPLY ? 'APPLY' : 'dry-run'}) sobre ${host}`)
  if (APPLY && (!HOST || !host.includes(HOST))) {
    throw new Error('--apply exige --host=<parte del host> contenido en DATABASE_URL')
  }

  // Criterio: puestos con padron_exist = la fecha más reciente de dim_puestos y sin actividad abierta.
  // (No se usa el snapshot del archivo: incluye filas que ya tuvieron baja.)
  const maxPadron = await prisma.$queryRaw<{ max: Date }[]>(Prisma.sql`SELECT max(padron_exist) AS max FROM dim_puestos`)
  const fechaPadron = maxPadron[0]?.max
  if (!fechaPadron) throw new Error('dim_puestos no tiene padron_exist')
  const puestos = await prisma.$queryRaw<PuestoEnPadron[]>(Prisma.sql`
    SELECT pu.id_sial_rol AS "idSialRol",
           -- CUIL y situación de revista del padrón (último snapshot del puesto), no de una actividad histórica.
           (SELECT sn.cuil FROM dim_carga_padron_snapshot sn WHERE sn.id_sial_rol = pu.id_sial_rol
            ORDER BY sn.fecha_corte DESC LIMIT 1) AS cuil,
           (SELECT sn.situacion_revista FROM dim_carga_padron_snapshot sn WHERE sn.id_sial_rol = pu.id_sial_rol
            ORDER BY sn.fecha_corte DESC LIMIT 1) AS "situacionRevista",
           pu.codigo_registro AS "codigoRegistro", pu.literal_puesto AS "literalPuesto",
           pu.especialidad, pu.efector
    FROM dim_puestos pu
    WHERE pu.padron_exist = ${fechaPadron}
      AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos a WHERE a.id_sial_rol = pu.id_sial_rol AND a.fecha_hasta IS NULL)`)
  const sesionRow = await prisma.$queryRaw<{ sesion_id: string }[]>(Prisma.sql`
    SELECT sesion_id FROM dim_carga_padron_snapshot ORDER BY fecha_corte DESC, id DESC LIMIT 1`)
  const sesionId = sesionRow[0]?.sesion_id ?? ''
  const categorias = await clasificarSinAbierta(puestos.map((p) => p.idSialRol), prisma)
  const sinJustificar: PuestoSinJustificar[] = []
  const plan = await planificarActividadesFaltantes(puestos, prisma, sinJustificar)
  const candidatos = puestos.filter((p) => categorias.get(p.idSialRol) !== 'historial_cerrado')
  const justif = await justificarPuestos(candidatos, prisma)
  const nDoc = candidatos.filter((p) => justif.get(p.idSialRol)?.documento).length
  const nConc = candidatos.filter((p) => justif.get(p.idSialRol)?.concurso).length
  const nAmbos = candidatos.filter((p) => justif.get(p.idSialRol)?.documento && justif.get(p.idSialRol)?.concurso).length
  const porId = new Map(puestos.map((p) => [p.idSialRol, p]))

  // (c) historial cerrado con fecha real: se listan, no se abren.
  const idsC = puestos.filter((p) => categorias.get(p.idSialRol) === 'historial_cerrado').map((p) => p.idSialRol)
  const detalleC = new Map<string, { fecha: string; motivo: string; otraAbierta: boolean }>()
  for (let i = 0; i < idsC.length; i += 500) {
    const r = await prisma.$queryRaw<{ id: string; fecha: Date | null; motivo: string | null; otra: boolean }[]>(Prisma.sql`
      SELECT x.id, ult.fecha_hasta AS fecha,
             COALESCE((SELECT b.mot_baja FROM baja_sial_registros b WHERE b.cargo = x.id
                       ORDER BY b.cargo_hasta DESC NULLS LAST LIMIT 1), pu.doc_resp_baja, pu.bl_motivo) AS motivo,
             EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.fecha_hasta IS NULL AND o.cuil IS NOT NULL
                     AND o.cuil = ult.cuil AND o.id_sial_rol <> x.id) AS otra
      FROM unnest(${idsC.slice(i, i + 500)}::text[]) AS x(id)
      JOIN dim_puestos pu ON pu.id_sial_rol = x.id
      LEFT JOIN LATERAL (SELECT a.fecha_hasta, a.cuil FROM dim_actividad_hechos a WHERE a.id_sial_rol = x.id
                         ORDER BY a.fecha_hasta DESC NULLS LAST, a.id DESC LIMIT 1) ult ON true`)
    for (const f of r) detalleC.set(f.id, { fecha: f.fecha ? f.fecha.toISOString().slice(0, 10) : '', motivo: f.motivo ?? '', otraAbierta: f.otra })
  }
  const esc = (v: unknown) => String(v ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ')
  const filasAB = plan.map((a) => ({
    categoria: categorias.get(a.idSialRol)!, id_sial_rol: a.idSialRol, cuil: a.cuil,
    carrera: porId.get(a.idSialRol)?.codigoRegistro, efector: porId.get(a.idSialRol)?.efector,
    puesto: porId.get(a.idSialRol)?.literalPuesto, codigo_cargo: a.codigoCargo ?? '', origen_codigo: a.origenCodigo,
    incidencia: a.conIncidencia ? 'si' : '',
    documento: a.justificacion.documento ? `${a.justificacion.documento} (${a.justificacion.documentoColumna})` : '',
    concurso: a.justificacion.concurso ?? '',
    justifica: a.justificacion.documento && a.justificacion.concurso ? 'ambos' : a.justificacion.documento ? 'documento' : 'concurso abierto',
  }))
  const tablaAB = (cat: string) => [
    `| id_sial_rol | carrera | efector | puesto | código de cargo | origen | incidencia | justifica | documento | concurso abierto |`,
    `|---|---|---|---|---|---|---|---|---|---|`,
    ...filasAB.filter((f) => f.categoria === cat).map((f) => `| ${f.id_sial_rol} | ${esc(f.carrera)} | ${esc(f.efector)} | ${esc(f.puesto)} | ${f.codigo_cargo} | ${f.origen_codigo} | ${f.incidencia} | ${f.justifica} | ${esc(f.documento)} | ${esc(f.concurso)} |`),
  ]
  const nA = filasAB.filter((f) => f.categoria === 'sin_actividad').length
  const nB = filasAB.filter((f) => f.categoria === 'cerradas_mismo_dia').length
  const conOtra = [...detalleC.values()].filter((d) => d.otraAbierta).length
  const lineas = [
    `# Dry-run: actividades para puestos del padrón sin actividad abierta`,
    ``,
    `- Base: ${host}. Solo lectura, no se escribió nada.`,
    `- Criterio: dim_puestos.padron_exist = ${fechaPadron.toISOString().slice(0, 10)} (el más reciente) y sin ninguna actividad abierta: ${puestos.length} puestos.`,
    `- Regla (decidida por Jorge): se abre solo si el puesto tiene documento de respaldo (doc_respald_alta, si no sr_doc_respald, si no doc_resp) O un concurso abierto (no_iniciado, autorizado, activo) cargado desde los Excel (id_sial_rol_baja, o persona designada con el CUIL del puesto). Sin ninguno no se abre.`,
    `- Candidatas por categoría: (a) sin ninguna actividad: ${candidatos.filter((p) => categorias.get(p.idSialRol) === 'sin_actividad').length}. (b) solo cerradas el mismo día: ${candidatos.filter((p) => categorias.get(p.idSialRol) === 'cerradas_mismo_dia').length}. Se abren: (a) ${nA}, (b) ${nB}.`,
    `- Candidatas (a)+(b): ${candidatos.length}. Con documento: ${nDoc}. Con concurso abierto: ${nConc}. Con ambos: ${nAmbos}. Sin ninguno (no se abren): ${sinJustificar.length}.`,
    `- Variante exigiendo documento Y concurso: ${nAmbos} se abrirían. Variante vigente (uno u otro): ${plan.length}.`,
    `- (c) Con historial cerrado con fecha real: **${idsC.length}** (${conOtra} con la persona en otra actividad abierta). No se abren; las decide Jorge.`,
    `- Candidatas (a)+(b) con código: ${plan.filter((a) => a.codigoCargo).length}; sin código: ${plan.filter((a) => !a.codigoCargo).length} (con incidencia: ${plan.filter((a) => a.conIncidencia).length}).`,
    `- Fecha desde de las actividades nuevas: la del día en que se aplique.`,
    ``,
    `## (a) Sin ninguna actividad`, ``, ...tablaAB('sin_actividad'), ``,
    `## (b) Solo cerradas el mismo día`, ``, ...tablaAB('cerradas_mismo_dia'), ``,
    `## Candidatas sin documento ni concurso abierto (no se abren)`, ``,
    `| id_sial_rol | categoría | carrera | efector | puesto |`,
    `|---|---|---|---|---|`,
    ...sinJustificar.map((x) => { const p = porId.get(x.idSialRol)!; return `| ${x.idSialRol} | ${x.categoria} | ${esc(p.codigoRegistro)} | ${esc(p.efector)} | ${esc(p.literalPuesto)} |` }),
    ``,
    `## (c) Historial cerrado con fecha real (no se abren)`, ``,
    `| id_sial_rol | carrera | efector | puesto | fecha de la última baja | motivo | otra actividad abierta de la persona |`,
    `|---|---|---|---|---|---|---|`,
    ...idsC.map((id) => {
      const p = porId.get(id)!
      const d = detalleC.get(id)
      return `| ${id} | ${esc(p.codigoRegistro)} | ${esc(p.efector)} | ${esc(p.literalPuesto)} | ${d?.fecha ?? ''} | ${esc(d?.motivo)} | ${d?.otraAbierta ? 'sí' : 'no'} |`
    }),
    ``,
  ]
  const filas = filasAB
  mkdirSync(INFORME.replace(/[\\/][^\\/]+$/, ''), { recursive: true })
  writeFileSync(INFORME, lineas.join('\n'))
  console.log(lineas.slice(0, 14).join('\n'))
  console.log(`Informe: ${INFORME}`)
  if (!APPLY) { console.log('DRY-RUN: no se escribiÃ³ nada.'); return }

  mkdirSync(BACKUPS, { recursive: true })
  writeFileSync(`${BACKUPS}${FECHA}_actividades_puestos_sin_actividad_propuesta.csv`, csv(filas))
  await prisma.$transaction(async (tx) => {
    const creadas = await abrirActividadesFaltantes(plan, new Date(), tx as never)
    const inc = await crearIncidenciasFaltantes(plan, porId, sesionId, tx as never)
    const quedan = await planificarActividadesFaltantes(puestos, tx as never)
    if (quedan.length) throw new Error(`Control: quedan ${quedan.length} puestos sin actividad abierta`)
    console.log(`Actividades creadas: ${creadas}. Incidencias creadas: ${inc}.`)
  }, { timeout: 120_000 })
  console.log('APPLY terminado.')
}
main().catch((e) => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
