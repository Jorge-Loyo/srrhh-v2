/**
 * Abre una actividad para los puestos del último padrón (dim_puestos.padron_exist máximo) sin actividad abierta, con la misma regla
 * que el procesador de carga semanal (procesadores/actividades-faltantes.ts): código de su última actividad,
 * si no el del mapeo MSGC, si no vacío (con incidencia si es gestionable). Nunca el número de carrera.
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/abrir-actividades-puestos-sin-actividad.ts                     # DRY-RUN
 *   DATABASE_URL=... npx tsx scripts/abrir-actividades-puestos-sin-actividad.ts --apply --host=<parte del host>
 *
 * Dry-run: solo lectura; escribe el informe en .agents/tasks/dim-wizard-etapa1/informe_dryrun_117.md.
 * --apply: respaldo CSV de lo que se va a crear, una transacción, control final.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Prisma, PrismaClient } from '@prisma/client'
import {
  abrirActividadesFaltantes, clasificarSinAbierta, crearIncidenciasFaltantes, justificarPuestos, planificarActividadesFaltantes,
  type PuestoEnPadron, type Justificacion,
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

  // Criterio: puestos con padron_exist = la fecha m�s reciente de dim_puestos y sin actividad abierta.
  // (No se usa el snapshot del archivo: incluye filas que ya tuvieron baja.)
  const maxPadron = await prisma.$queryRaw<{ max: Date }[]>(Prisma.sql`SELECT max(padron_exist) AS max FROM dim_puestos`)
  const fechaPadron = maxPadron[0]?.max
  if (!fechaPadron) throw new Error('dim_puestos no tiene padron_exist')
  const puestos = await prisma.$queryRaw<PuestoEnPadron[]>(Prisma.sql`
    SELECT pu.id_sial_rol AS "idSialRol",
           (SELECT a.cuil FROM dim_actividad_hechos a WHERE a.id_sial_rol = pu.id_sial_rol AND a.cuil IS NOT NULL
            ORDER BY a.fecha_desde DESC, a.id DESC LIMIT 1) AS cuil,
           (SELECT a.situacion_revista FROM dim_actividad_hechos a WHERE a.id_sial_rol = pu.id_sial_rol
            ORDER BY a.fecha_desde DESC, a.id DESC LIMIT 1) AS "situacionRevista",
           pu.codigo_registro AS "codigoRegistro", pu.literal_puesto AS "literalPuesto",
           pu.especialidad, pu.efector
    FROM dim_puestos pu
    WHERE pu.padron_exist = ${fechaPadron}
      AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos a WHERE a.id_sial_rol = pu.id_sial_rol AND a.fecha_hasta IS NULL)`)
  const sesionRow = await prisma.$queryRaw<{ sesion_id: string }[]>(Prisma.sql`
    SELECT sesion_id FROM dim_carga_padron_snapshot ORDER BY fecha_corte DESC, id DESC LIMIT 1`)
  const sesionId = sesionRow[0]?.sesion_id ?? ''
  const categorias = await clasificarSinAbierta(puestos.map((p) => p.idSialRol), prisma)
  const plan = await planificarActividadesFaltantes(puestos, prisma)
  // Documento y concurso abierto son datos informativos del informe; no condicionan la apertura.
  const justif = await justificarPuestos(puestos, prisma)
  const sinJ: Justificacion = { documento: null, documentoColumna: null, concurso: null }
  const jus = (id: string) => justif.get(id) ?? sinJ
  const nDoc = puestos.filter((p) => jus(p.idSialRol).documento).length
  const nConc = puestos.filter((p) => jus(p.idSialRol).concurso).length
  const nAmbos = puestos.filter((p) => jus(p.idSialRol).documento && jus(p.idSialRol).concurso).length
  const porId = new Map(puestos.map((p) => [p.idSialRol, p]))

  const esc = (v: unknown) => String(v ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ')
  const filasAB = plan.map((a) => ({
    categoria: categorias.get(a.idSialRol)!, id_sial_rol: a.idSialRol, cuil: a.cuil,
    carrera: porId.get(a.idSialRol)?.codigoRegistro, efector: porId.get(a.idSialRol)?.efector,
    puesto: porId.get(a.idSialRol)?.literalPuesto, codigo_cargo: a.codigoCargo ?? '', origen_codigo: a.origenCodigo,
    incidencia: a.conIncidencia ? 'si' : '',
    documento: jus(a.idSialRol).documento ? `${jus(a.idSialRol).documento} (${jus(a.idSialRol).documentoColumna})` : '',
    concurso: jus(a.idSialRol).concurso ?? '',
    justifica: jus(a.idSialRol).documento && jus(a.idSialRol).concurso ? 'ambos' : jus(a.idSialRol).documento ? 'documento' : jus(a.idSialRol).concurso ? 'concurso abierto' : 'ninguno',
  }))
  const tablaAB = (cat: string) => [
    `| id_sial_rol | carrera | efector | puesto | c�digo de cargo | origen | incidencia | justifica | documento | concurso abierto |`,
    `|---|---|---|---|---|---|---|---|---|---|`,
    ...filasAB.filter((f) => f.categoria === cat).map((f) => `| ${f.id_sial_rol} | ${esc(f.carrera)} | ${esc(f.efector)} | ${esc(f.puesto)} | ${f.codigo_cargo} | ${f.origen_codigo} | ${f.incidencia} | ${f.justifica} | ${esc(f.documento)} | ${esc(f.concurso)} |`),
  ]
  const nA = filasAB.filter((f) => f.categoria === 'sin_actividad').length
  const nB = filasAB.filter((f) => f.categoria === 'cerradas_mismo_dia').length
  const nC = filasAB.filter((f) => f.categoria === 'historial_cerrado').length
  const lineas = [
    `# Dry-run: actividades para puestos del padron sin actividad abierta`,
    ``,
    `- Base: ${host}. Solo lectura, no se escribio nada.`,
    `- Criterio: dim_puestos.padron_exist = ${fechaPadron.toISOString().slice(0, 10)} (el mas reciente) y sin ninguna actividad abierta: ${puestos.length} puestos.`,
    `- Regla: todo puesto del padron sin actividad abierta queda con una abierta, sin otros filtros. Codigo: el de su ultima actividad con codigo real, si no el del mapeo MSGC, si no vacio (con incidencia si es gestionable). Nunca el numero de carrera.`,
    `- Se abren: ${plan.length} (a: sin ninguna actividad ${nA}; b: solo cerradas el mismo dia ${nB}; c: con historial cerrado con fecha real ${nC}).`,
    `- Con codigo: ${plan.filter((a) => a.codigoCargo).length}; sin codigo: ${plan.filter((a) => !a.codigoCargo).length} (con incidencia: ${plan.filter((a) => a.conIncidencia).length}).`,
    `- Informativo (no condiciona): con documento de respaldo ${nDoc}, con concurso abierto ${nConc}, con ambos ${nAmbos}, con ninguno ${puestos.length - puestos.filter((p) => jus(p.idSialRol).documento || jus(p.idSialRol).concurso).length}.`,
    `- Fecha desde de las actividades nuevas: la del dia en que se aplique.`,
    ``,
    `## (a) Sin ninguna actividad`, ``, ...tablaAB('sin_actividad'), ``,
    `## (b) Solo cerradas el mismo dia`, ``, ...tablaAB('cerradas_mismo_dia'), ``,
    `## (c) Con historial cerrado con fecha real`, ``, ...tablaAB('historial_cerrado'), ``,
  ]
  const filas = filasAB
  mkdirSync(INFORME.replace(/[\\/][^\\/]+$/, ''), { recursive: true })
  writeFileSync(INFORME, lineas.join('\n'))
  console.log(lineas.slice(0, 10).join('\n'))
  console.log(`Informe: ${INFORME}`)
  if (!APPLY) { console.log('DRY-RUN: no se escribió nada.'); return }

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
