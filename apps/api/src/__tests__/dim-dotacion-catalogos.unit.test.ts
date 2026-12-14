import { describe, it, expect, vi, beforeEach } from 'vitest'

// Los catálogos (efectores, carreras, puestos) llenan los filtros de varias pantallas: alcanza con el
// permiso de cualquiera de ellas. requirePermiso es el real; solo se simula la tabla role_permisos.
const permisosDelRol = vi.hoisted(() => ({ lista: [] as { modulo: string; accion: string }[] }))
const rolePermiso = vi.hoisted(() => ({
  findFirst: vi.fn(async ({ where }: { where: { permiso: { OR: { modulo: string; accion: string }[] } } }) =>
    permisosDelRol.lista.some((p) => where.permiso.OR.some((o) => o.modulo === p.modulo && o.accion === p.accion)) ? { id: 'rp' } : null),
}))
vi.mock('../shared/prisma.js', () => ({ prisma: { rolePermiso } }))
vi.mock('../shared/middleware/auth.middleware.js', () => ({
  authenticate: async (request: { user?: unknown }) => { request.user = { roleId: 'r1', rolSlug: 'director' } },
}))
vi.mock('../modules/dim-dotacion/dim-dotacion.service.js', () => ({
  listDimDotacionService: vi.fn(async () => ({ data: [] })),
  getDimDotacionKpisService: vi.fn(async () => ({})),
  getDimPersonaDotacionService: vi.fn(async () => ({})),
  listDimEfectoresService: vi.fn(async () => []),
  listDimCarrerasService: vi.fn(async () => []),
  listDimPuestosService: vi.fn(async () => []),
}))

const { default: Fastify } = await import('fastify')
const { dimDotacionRoutes } = await import('../modules/dim-dotacion/dim-dotacion.routes.js')

async function get(url: string) {
  const app = Fastify()
  await app.register(dimDotacionRoutes, { prefix: '/api/v1/dim-dotacion' })
  const res = await app.inject({ method: 'GET', url: `/api/v1/dim-dotacion${url}` })
  await app.close()
  return res
}

const CON_FILTROS = [
  'dotacion:ver', 'cargos:ver', 'cargos:tab:ver-cargos', 'cargos:tab:cobertura-vacantes', 'cargos:tab:concurso',
  'cargos:tab:nuevos-cargos', 'dim_incidencias:ver', 'dim_kanban:ver', 'reportes:ver', 'concursos-cph:ver', 'concursos-ceetps:ver',
]
const rol = (clave: string) => {
  const i = clave.indexOf(':')
  return [{ modulo: clave.slice(0, i), accion: clave.slice(i + 1) }]
}

beforeEach(() => { permisosDelRol.lista = [] })

describe('GET /dim-dotacion — catálogos para filtros', () => {
  it.each(CON_FILTROS)('%s alcanza para leer efectores y carreras', async (clave) => {
    permisosDelRol.lista = rol(clave)
    expect((await get('/efectores')).statusCode).toBe(200)
    expect((await get('/carreras')).statusCode).toBe(200)
  })

  it('un rol sin pantallas con filtros recibe 403', async () => {
    permisosDelRol.lista = rol('perfil:ver')
    expect((await get('/efectores')).statusCode).toBe(403)
  })

  it('el listado de dotación sigue pidiendo dotacion:ver', async () => {
    permisosDelRol.lista = rol('dim_incidencias:ver')
    expect((await get('')).statusCode).toBe(403)
  })
})
