import { describe, it, expect, vi, beforeEach } from 'vitest'
// El selector de /cargos/alta (GET /dim-incidencias/cargos?universo=pou|estructura) lo puede usar quien tiene
// solicitudes-alta:crear aunque no tenga dim_incidencias:ver. El resto de /dim-incidencias sigue pidiendo
// dim_incidencias. requirePermiso es el real; solo se simula la tabla role_permisos.
const permisosDelRol = vi.hoisted(() => ({ lista: [] as { modulo: string; accion: string }[] }))
const rolePermiso = vi.hoisted(() => ({
  findFirst: vi.fn(async ({ where }: { where: { permiso: { OR: { modulo: string; accion: string }[] } } }) =>
    permisosDelRol.lista.some((p) => where.permiso.OR.some((o) => o.modulo === p.modulo && o.accion === p.accion)) ? { id: 'rp' } : null),
}))
vi.mock('../shared/prisma.js', () => ({ prisma: { rolePermiso } }))
vi.mock('../shared/middleware/auth.middleware.js', () => ({
  authenticate: async (request: { user?: unknown }) => { request.user = { roleId: 'r1', rolSlug: 'director' } },
}))
const servicios = vi.hoisted(() => ({
  listDimCargosService: vi.fn(async () => ({ rows: [], total: 0, page: 1, limit: 40, pages: 0 })),
  listDimIncidenciasService: vi.fn(async () => ({ data: [] })),
  getAnalisisCargaService: vi.fn(async () => []),
  getDimConcursoService: vi.fn(async () => ({})),
  listDimConcursosService: vi.fn(async () => ({ data: [] })),
}))
vi.mock('../modules/dim-incidencias/dim-incidencias.service.js', () => servicios)
const { default: Fastify } = await import('fastify')
const { dimIncidenciasRoutes } = await import('../modules/dim-incidencias/dim-incidencias.routes.js')
async function get(url: string) {
  const app = Fastify()
  await app.register(dimIncidenciasRoutes, { prefix: '/api/v1/dim-incidencias' })
  const res = await app.inject({ method: 'GET', url: `/api/v1/dim-incidencias${url}` })
  await app.close()
  return res
}
const soloAlta = [{ modulo: 'solicitudes-alta', accion: 'crear' }]
beforeEach(() => {
  vi.clearAllMocks()
  permisosDelRol.lista = soloAlta
})
describe('GET /dim-incidencias/cargos — permiso del selector de /cargos/alta', () => {
  it.each(['pou', 'estructura'])('universo=%s: un rol con solicitudes-alta:crear (sin dim_incidencias:ver) pasa', async (universo) => {
    const res = await get(`/cargos?universo=${universo}`)
    expect(res.statusCode).toBe(200)
    expect(servicios.listDimCargosService).toHaveBeenCalledTimes(1)
  })
  it('sin universo: ese mismo rol recibe 403', async () => {
    const res = await get('/cargos')
    expect(res.statusCode).toBe(403)
    expect(servicios.listDimCargosService).not.toHaveBeenCalled()
  })
  it('universo inválido: 403 para ese rol (no abre el listado completo)', async () => {
    const res = await get('/cargos?universo=todos')
    expect(res.statusCode).toBe(403)
  })
  it('un rol con dim_incidencias:ver sigue pasando con y sin universo', async () => {
    permisosDelRol.lista = [{ modulo: 'dim_incidencias', accion: 'ver' }]
    expect((await get('/cargos')).statusCode).toBe(200)
    expect((await get('/cargos?universo=pou')).statusCode).toBe(200)
  })
  it('un rol sin ninguno de los dos permisos recibe 403 también con universo', async () => {
    permisosDelRol.lista = [{ modulo: 'solicitudes-alta', accion: 'ver' }]
    expect((await get('/cargos?universo=estructura')).statusCode).toBe(403)
  })
})
describe('resto de /dim-incidencias — sigue exigiendo dim_incidencias', () => {
  it.each(['/', '/analisis', '/concursos', '/concursos/abc', '/analisis/bloqueados'])('%s: 403 con solo solicitudes-alta:crear', async (url) => {
    const res = await get(url)
    expect(res.statusCode).toBe(403)
    expect(servicios.listDimIncidenciasService).not.toHaveBeenCalled()
  })
})
