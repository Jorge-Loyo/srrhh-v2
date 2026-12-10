import { describe, it, expect, vi, beforeEach } from 'vitest'

// Las escrituras de /dim-concursos-cph piden concursos-cph/editar (el par dim-concursos-cph/editar no existe en la tabla permisos).
// requirePermiso es el real; solo se simula la tabla role_permisos y los servicios.
const permisosDelRol = vi.hoisted(() => ({ lista: [] as { modulo: string; accion: string }[] }))
const rolePermiso = vi.hoisted(() => ({
  findFirst: vi.fn(async ({ where }: { where: { permiso: { OR: { modulo: string; accion: string }[] } } }) =>
    permisosDelRol.lista.some((p) => where.permiso.OR.some((o) => o.modulo === p.modulo && o.accion === p.accion)) ? { id: 'rp' } : null),
}))
vi.mock('../shared/prisma.js', () => ({ prisma: { rolePermiso } }))
vi.mock('../shared/middleware/auth.middleware.js', () => ({
  authenticate: async (request: { user?: unknown }) => { request.user = { id: 'u1', roleId: 'r1', rolSlug: 'concursales_cph' } },
}))
vi.mock('../modules/dim-concursos-comun/etapa1.routes.js', () => ({
  // Simula el GET /:id de etapa 1 para comprobar que /jurados-vigentes se declara antes.
  registrarRutasEtapa1: vi.fn((app: { get: (p: string, h: () => Promise<unknown>) => void }) => { app.get('/:id', async () => ({ ruta: 'id' })) }),
}))
const servicios = vi.hoisted(() => {
  const ok = () => vi.fn(async () => ({ ok: true }))
  return {
    patchDimConcursoCphService: ok(), listDimConcursosCphService: ok(), suspenderDimConcursoCphService: ok(),
    declararDesiertoDimCphService: ok(), designarDimConcursoCphService: ok(), asignarDesignadoDimCphService: ok(),
  }
})
vi.mock('../modules/dim-concursos-cph/dim-concursos-cph.service.js', () => servicios)
const inscriptos = vi.hoisted(() => {
  const ok = () => vi.fn(async () => ({ ok: true }))
  return {
    listDimInscriptosCphService: ok(), createDimInscriptoCphService: ok(), updateDimInscriptoCphService: ok(),
    deleteDimInscriptoCphService: ok(), cerrarInscripcionDimCphService: ok(), reabrirInscripcionDimCphService: ok(),
    publicarExamenDimCphService: ok(), confirmarPresentadosDimCphService: ok(), revertirPresentadosDimCphService: ok(),
    confirmarOrdenMeritoDimCphService: ok(), revertirOrdenMeritoDimCphService: ok(),
  }
})
vi.mock('../modules/dim-concursos-cph/dim-inscriptos-cph.service.js', () => inscriptos)
const jurado = vi.hoisted(() => {
  const ok = () => vi.fn(async () => ({ ok: true }))
  return {
    getDimJuradoVigenteService: ok(), generarDimSorteoJuradoService: ok(), confirmarDimSorteoService: ok(),
    revertirConfirmacionDimSorteoService: ok(), cancelarDimSorteoService: ok(),
    reutilizarDimJuradoService: ok(), listDimJuradosVigentesService: ok(),
  }
})
vi.mock('../modules/dim-concursos-cph/dim-sorteoJurado.service.js', () => jurado)
const om = vi.hoisted(() => ({
  listDimOmDisponiblesService: vi.fn(async () => ({ ok: true })),
  designarDimDesdeOmService: vi.fn(async () => ({ ok: true })),
}))
vi.mock('../modules/dim-concursos-cph/dim-omSalto.service.js', () => om)

const { default: Fastify } = await import('fastify')
const { dimConcursosCphRoutes } = await import('../modules/dim-concursos-cph/dim-concursos-cph.routes.js')

const ID = '11111111-1111-4111-8111-111111111111'
const PERSONA = '22222222-2222-4222-8222-222222222222'

async function llamar(method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown) {
  const app = Fastify()
  await app.register(dimConcursosCphRoutes, { prefix: '/api/v1/dim-concursos-cph' })
  const res = await app.inject({ method, url: `/api/v1/dim-concursos-cph${url}`, payload: payload as object | undefined })
  await app.close()
  return res
}

beforeEach(() => {
  vi.clearAllMocks()
  permisosDelRol.lista = []
})

describe('escrituras de /dim-concursos-cph: permiso concursos-cph/editar', () => {
  const casos: [string, 'PATCH' | 'POST', string, unknown][] = [
    ['PATCH /:id', 'PATCH', `/${ID}`, { disposicion: 'X' }],
    ['POST /:id/inscriptos', 'POST', `/${ID}/inscriptos`, { apellido: 'Perez', nombre: 'Ana' }],
    ['POST /:id/designar', 'POST', `/${ID}/designar`, { personaId: PERSONA, fechaDesde: '2026-01-01' }],
    ['POST /:id/jurado/confirmar', 'POST', `/${ID}/jurado/confirmar`, {}],
  ]
  it.each(casos)('%s: sin el permiso recibe 403', async (_n, method, url, body) => {
    permisosDelRol.lista = [{ modulo: 'dim-concursos-cph', accion: 'editar' }]
    const res = await llamar(method, url, body)
    expect(res.statusCode).toBe(403)
  })
  it.each(casos)('%s: con concursos-cph/editar pasa', async (_n, method, url, body) => {
    permisosDelRol.lista = [{ modulo: 'concursos-cph', accion: 'editar' }]
    const res = await llamar(method, url, body)
    expect(res.statusCode).toBe(200)
  })
})

describe('salto por OM: permiso concursos-cph/tab:autorizacion-jurado', () => {
  it('GET /:id/om-disponibles: solo con editar (sin la tab) recibe 403', async () => {
    permisosDelRol.lista = [{ modulo: 'concursos-cph', accion: 'editar' }]
    expect((await llamar('GET', `/${ID}/om-disponibles`)).statusCode).toBe(403)
    expect(om.listDimOmDisponiblesService).not.toHaveBeenCalled()
  })
  it('GET /:id/om-disponibles y POST /:id/om/designar pasan con la tab', async () => {
    permisosDelRol.lista = [{ modulo: 'concursos-cph', accion: 'tab:autorizacion-jurado' }]
    expect((await llamar('GET', `/${ID}/om-disponibles`)).statusCode).toBe(200)
    const res = await llamar('POST', `/${ID}/om/designar`, { integranteId: PERSONA })
    expect(res.statusCode).toBe(200)
    expect(om.designarDimDesdeOmService).toHaveBeenCalledWith(ID, PERSONA, undefined, 'u1')
  })
})

describe('GET /jurados-vigentes', () => {
  it('se resuelve antes que /:id (llama al listado de jurados)', async () => {
    const res = await llamar('GET', '/jurados-vigentes')
    expect(res.statusCode).toBe(200)
    expect(res.json()).not.toEqual({ ruta: 'id' })
    expect(jurado.listDimJuradosVigentesService).toHaveBeenCalledTimes(1)
  })
})
