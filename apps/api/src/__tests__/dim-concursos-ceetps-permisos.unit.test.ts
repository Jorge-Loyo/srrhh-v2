import { describe, it, expect, vi, beforeEach } from 'vitest'

// Las escrituras de /dim-concursos-ceetps piden concursos-ceetps/editar, igual que la pantalla: el par
// dim-concursos-ceetps/editar no existe en la tabla permisos y dejaba a todos salvo admin con 403.
// requirePermiso es el real; solo se simula la tabla role_permisos y los servicios.
const permisosDelRol = vi.hoisted(() => ({ lista: [] as { modulo: string; accion: string }[] }))
const rolePermiso = vi.hoisted(() => ({
  findFirst: vi.fn(async ({ where }: { where: { permiso: { OR: { modulo: string; accion: string }[] } } }) =>
    permisosDelRol.lista.some((p) => where.permiso.OR.some((o) => o.modulo === p.modulo && o.accion === p.accion)) ? { id: 'rp' } : null),
}))
vi.mock('../shared/prisma.js', () => ({ prisma: { rolePermiso } }))
vi.mock('../shared/middleware/auth.middleware.js', () => ({
  authenticate: async (request: { user?: unknown }) => { request.user = { id: 'u1', roleId: 'r1', rolSlug: 'sgrasv' } },
}))
vi.mock('../modules/dim-concursos-comun/etapa1.routes.js', () => ({ registrarRutasEtapa1: vi.fn() }))
const ok = vi.hoisted(() => () => vi.fn(async () => ({ ok: true })))
vi.mock('../modules/dim-concursos-ceetps/dim-concursos-ceetps.service.js', () => ({
  listDimConcursosCeetpsService: ok(), patchDimConcursoCeetpsService: ok(), suspenderDimConcursoCeetpsService: ok(),
  declararDesiertoDimCeetpsService: ok(), designarDimConcursoCeetpsService: ok(),
}))
vi.mock('../modules/dim-concursos-ceetps/dim-inscriptos-jurado-ceetps.service.js', () => ({
  listDimInscriptosCeetpsService: ok(), createDimInscriptoCeetpsService: ok(), updateDimInscriptoCeetpsService: ok(),
  deleteDimInscriptoCeetpsService: ok(), cerrarInscripcionDimCeetpsService: ok(), reabrirInscripcionDimCeetpsService: ok(),
  confirmarOrdenMeritoDimCeetpsService: ok(), revertirOrdenMeritoDimCeetpsService: ok(), listDimJuradoCeetpsService: ok(),
  addDimMiembroJuradoCeetpsService: ok(), deleteDimMiembroJuradoCeetpsService: ok(),
}))

const { default: Fastify } = await import('fastify')
const { dimConcursosCeetpsRoutes } = await import('../modules/dim-concursos-ceetps/dim-concursos-ceetps.routes.js')

const ID = '11111111-1111-4111-8111-111111111111'

async function llamar(method: 'POST' | 'PATCH', url: string) {
  const app = Fastify()
  await app.register(dimConcursosCeetpsRoutes, { prefix: '/api/v1/dim-concursos-ceetps' })
  const res = await app.inject({ method, url: `/api/v1/dim-concursos-ceetps${url}`, payload: {} })
  await app.close()
  return res
}

beforeEach(() => { permisosDelRol.lista = [] })

describe('escrituras de /dim-concursos-ceetps: permiso concursos-ceetps/editar', () => {
  const casos: [string, 'PATCH' | 'POST', string][] = [
    ['PATCH /:id', 'PATCH', `/${ID}`],
    ['POST /:id/inscripciones/cerrar', 'POST', `/${ID}/inscripciones/cerrar`],
    ['POST /:id/orden-merito/confirmar', 'POST', `/${ID}/orden-merito/confirmar`],
  ]
  it.each(casos)('%s: con concursos-ceetps/editar pasa el control de permisos', async (_n, method, url) => {
    permisosDelRol.lista = [{ modulo: 'concursos-ceetps', accion: 'editar' }]
    expect((await llamar(method, url)).statusCode).not.toBe(403)
  })
  it.each(casos)('%s: con solo concursos-ceetps/ver recibe 403', async (_n, method, url) => {
    permisosDelRol.lista = [{ modulo: 'concursos-ceetps', accion: 'ver' }]
    expect((await llamar(method, url)).statusCode).toBe(403)
  })
})
