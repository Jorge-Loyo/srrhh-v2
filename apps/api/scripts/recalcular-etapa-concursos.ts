/**
 * Recalcula dim_concurso.etapa a partir del sub-estado (misma regla que el wizard, etapaDeSubEstado).
 * El Actualizador cargaba como máximo la etapa 2, así que concursos con orden de mérito, IFACS o
 * designación quedaban en la etapa 2. Solo SUBE la etapa (nunca la baja) y no toca concursos
 * suspendidos, no iniciados ni en borrador.
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/recalcular-etapa-concursos.ts                     # DRY-RUN
 *   DATABASE_URL=... npx tsx scripts/recalcular-etapa-concursos.ts --apply --host=<parte del host>
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { prisma } from '../src/shared/prisma.js'
import { etapaDeSubEstado } from '../src/modules/dim-concursos-comun/etapa1.core.js'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const HOST = args.find((a) => a.startsWith('--host='))?.slice('--host='.length)
const BACKUPS = fileURLToPath(new URL('../../../.agents/backups/', import.meta.url))
if (APPLY && (!HOST || !(process.env.DATABASE_URL ?? '').includes(HOST))) {
  console.error('--apply requiere --host=<parte del host> que coincida con DATABASE_URL')
  process.exit(1)
}

const concursos = await prisma.dimConcurso.findMany({
  where: { estado: { in: ['activo', 'autorizado', 'finalizado'] } },
  select: { id: true, tipo: true, estado: true, etapa: true, codigoCargo: true, cph: { select: { subEstado: true } }, ceetps: { select: { subEstado: true } } },
})
const cambios: { id: string; tipo: string; codigoCargo: string | null; subEstado: string | null; de: number | null; a: number }[] = []
for (const c of concursos) {
  const sub = (c.tipo === 'cph' ? c.cph?.subEstado : c.ceetps?.subEstado) ?? null
  if (!sub) continue
  const calc = etapaDeSubEstado(c.tipo, sub)
  if (calc > (c.etapa ?? 1)) cambios.push({ id: c.id, tipo: c.tipo, codigoCargo: c.codigoCargo, subEstado: sub, de: c.etapa, a: calc })
}
const resumen = new Map<string, number>()
for (const x of cambios) {
  const k = `${x.tipo} etapa ${x.de ?? '-'} -> ${x.a}`
  resumen.set(k, (resumen.get(k) ?? 0) + 1)
}
console.log(`${APPLY ? 'APLICAR' : 'DRY-RUN'}: ${cambios.length} de ${concursos.length} concursos suben de etapa`)
for (const [k, n] of [...resumen].sort()) console.log(`  ${n}  ${k}`)
mkdirSync(BACKUPS, { recursive: true })
const archivo = `${BACKUPS}${new Date().toISOString().slice(0, 10)}_recalcular_etapa_${APPLY ? 'aplicado' : 'propuesta'}.csv`
writeFileSync(archivo, ['id,tipo,codigo_cargo,sub_estado,etapa_antes,etapa_nueva', ...cambios.map((x) => [x.id, x.tipo, x.codigoCargo ?? '', `"${x.subEstado}"`, x.de ?? '', x.a].join(','))].join('\n') + '\n')
console.log(`detalle: ${archivo}`)
if (APPLY && cambios.length) {
  let n = 0
  for (const x of cambios) n += (await prisma.dimConcurso.updateMany({ where: { id: x.id, etapa: x.de }, data: { etapa: x.a } })).count
  console.log(`actualizados: ${n}`)
}
await prisma.$disconnect()
