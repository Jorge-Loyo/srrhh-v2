/**
 * La etapa 1 de los concursos ya no pide autorización: aprueba las autorizaciones de etapa 1 que
 * quedaron pendientes con la regla anterior (mismo camino que la pantalla Autorizaciones), así se
 * aplican los cambios propuestos y el concurso pasa a la etapa 2. Si la cadena tenía paso del
 * Director, lo aprueba también.
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/aprobar-etapa1-pendientes.ts                     # DRY-RUN
 *   DATABASE_URL=... npx tsx scripts/aprobar-etapa1-pendientes.ts --apply --host=<parte del host>
 */
import { prisma } from '../src/shared/prisma.js'
import { aprobarAutorizacionService } from '../src/modules/autorizaciones/autorizaciones.service.js'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const HOST = args.find((a) => a.startsWith('--host='))?.slice('--host='.length)
const OBS = 'Aprobada al pasar a la regla nueva: la etapa 1 de los concursos no requiere autorización.'

if (APPLY && (!HOST || !(process.env.DATABASE_URL ?? '').includes(HOST))) {
  console.error('--apply requiere --host=<parte del host> que coincida con DATABASE_URL')
  process.exit(1)
}

const admin = await prisma.usuario.findFirst({ where: { role: { slug: 'admin' } }, select: { id: true, username: true } })
if (!admin) throw new Error('No hay usuario admin')

const pendientes = () => prisma.dimAutorizacion.findMany({
  where: { estado: 'pendiente', referenciaTipo: 'dim_concurso' },
  orderBy: { createdAt: 'asc' },
})

const inicial = await pendientes()
console.log(`${APPLY ? 'APLICAR' : 'DRY-RUN'}: ${inicial.length} autorizaciones de etapa 1 pendientes (resuelve ${admin.username})`)
for (const a of inicial) console.log(`  ${a.id}  ${a.tipo}  concurso ${a.referenciaId}`)
if (!APPLY) { await prisma.$disconnect(); process.exit(0) }

const errores: string[] = []
// Hasta 3 vueltas: aprobar el paso SGRASV puede dejar pendiente el del Director.
for (let vuelta = 1; vuelta <= 3; vuelta++) {
  const lista = await pendientes()
  if (!lista.length) break
  for (const a of lista) {
    try {
      await aprobarAutorizacionService(a.id, admin.id, 'admin', OBS)
      console.log(`  aprobada ${a.id} (vuelta ${vuelta})`)
    } catch (e) {
      errores.push(`${a.id}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
}
const quedan = await pendientes()
const concursos = await prisma.dimConcurso.findMany({
  where: { id: { in: inicial.map((a) => a.referenciaId) } },
  select: { id: true, codigoCargo: true, etapa: true, estado: true, cph: { select: { subEstado: true } }, ceetps: { select: { subEstado: true } } },
})
for (const c of concursos) console.log(`  concurso ${c.id} ${c.codigoCargo ?? '(sin cargo)'} -> etapa ${c.etapa}, ${c.estado}, ${c.cph?.subEstado ?? c.ceetps?.subEstado}`)
console.log(`quedan pendientes: ${quedan.length}`)
if (errores.length) console.log(`errores:\n  ${[...new Set(errores)].join('\n  ')}`)
await prisma.$disconnect()
