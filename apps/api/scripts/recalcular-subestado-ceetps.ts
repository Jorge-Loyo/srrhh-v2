/**
 * CEETPS: el sub-estado quedó con la ETAPA del Excel ("6 - tad", "2 - autorizado", …) por una importación
 * vieja. En el Excel esa columna (ESTADO CONCURSO) es la etapa; la de SUB ESTADO viene vacía. El sub-estado
 * del sistema se calcula de los datos del concurso (calcDimConcursoCeetps). Este script lo recalcula para
 * los concursos cuyo sub-estado tiene el formato de etapa o está vacío; la etapa (dim_concurso.etapa) no se toca.
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/recalcular-subestado-ceetps.ts                     # DRY-RUN
 *   DATABASE_URL=... npx tsx scripts/recalcular-subestado-ceetps.ts --apply --host=<parte del host>
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { prisma } from '../src/shared/prisma.js'
import { calcDimConcursoCeetps } from '../src/modules/dim-concursos-ceetps/dim-concursosCeetps.calc.js'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const HOST = args.find((a) => a.startsWith('--host='))?.slice('--host='.length)
const BACKUPS = fileURLToPath(new URL('../../../.agents/backups/', import.meta.url))
if (APPLY && (!HOST || !(process.env.DATABASE_URL ?? '').includes(HOST))) {
  console.error('--apply requiere --host=<parte del host> que coincida con DATABASE_URL')
  process.exit(1)
}
const FORMATO_ETAPA = /^\s*\d+\s*-/

const filas = await prisma.dimConcursoCeetps.findMany({
  include: { concurso: { select: { id: true, estado: true, etapa: true, eeBaja: true, eeConcurso: true, codigoCargo: true } } },
})
const cambios: { concursoId: string; codigoCargo: string | null; estado: string; etapa: number | null; de: string | null; a: string }[] = []
for (const h of filas) {
  const actual = h.subEstado
  if (actual && !FORMATO_ETAPA.test(actual) && actual.toLowerCase() !== 'activo') continue
  const r = calcDimConcursoCeetps({
    ...(h as unknown as Record<string, unknown>),
    suspendido: h.concurso.estado === 'suspendido',
    eeBaja: h.concurso.eeBaja,
    eeConcurso: h.concurso.eeConcurso ?? h.expedienteConcurso ?? null,
  } as never)
  if (r.subEstado !== actual) {
    cambios.push({ concursoId: h.concursoId, codigoCargo: h.concurso.codigoCargo, estado: h.concurso.estado, etapa: h.concurso.etapa, de: actual, a: r.subEstado })
  }
}
const resumen = new Map<string, number>()
for (const c of cambios) {
  const k = `${c.de ?? '(vacío)'} -> ${c.a}`
  resumen.set(k, (resumen.get(k) ?? 0) + 1)
}
console.log(`${APPLY ? 'APLICAR' : 'DRY-RUN'}: ${cambios.length} de ${filas.length} concursos CEETPS cambian de sub-estado`)
for (const [k, n] of [...resumen].sort((a, b) => b[1] - a[1])) console.log(`  ${n}  ${k}`)
mkdirSync(BACKUPS, { recursive: true })
const archivo = `${BACKUPS}${new Date().toISOString().slice(0, 10)}_subestado_ceetps_${APPLY ? 'aplicado' : 'propuesta'}.csv`
writeFileSync(archivo, ['concurso_id,codigo_cargo,estado,etapa,sub_estado_antes,sub_estado_nuevo', ...cambios.map((c) => [c.concursoId, c.codigoCargo ?? '', c.estado, c.etapa ?? '', `"${c.de ?? ''}"`, `"${c.a}"`].join(','))].join('\n') + '\n')
console.log(`detalle: ${archivo}`)
if (APPLY) {
  let n = 0
  for (const c of cambios) n += (await prisma.dimConcursoCeetps.updateMany({ where: { concursoId: c.concursoId, subEstado: c.de }, data: { subEstado: c.a } })).count
  console.log(`actualizados: ${n}`)
}
await prisma.$disconnect()
