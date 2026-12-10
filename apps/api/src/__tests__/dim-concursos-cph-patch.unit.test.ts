import { describe, it, expect, vi, beforeEach } from 'vitest'

// patchDimConcursoCphService: un PATCH de etapas 2 a 5 no debe apagar pendienteAutorizacion.
const fn = () => vi.fn()
const db = {
  dimConcurso: { findUnique: fn(), update: fn() },
  dimConcursoCph: { update: fn() },
  dimAutorizacion: { findFirst: fn() },
  $transaction: fn(),
}
const LEGACY = ['cargo', 'concurso', 'concursoCph', 'persona', 'ocupacion', 'hospital']
const prismaMock: Record<string, unknown> = new Proxy(db as Record<string, unknown>, {
  get(t, p: string) {
    if (LEGACY.includes(p)) throw new Error(`acceso a modelo legacy: ${p}`)
    return t[p]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
vi.mock('../modules/autorizaciones/autorizaciones.service.js', () => ({
  autoAprobarConcurso: vi.fn(), crearAutorizacion: vi.fn(), resolverSlugPorPermiso: vi.fn(),
  usuarioPuedeResolverSgrasv: vi.fn(async () => false),
}))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../modules/tareas/tareas.service.js', () => ({ cerrarTareasDeConcurso: vi.fn() }))
vi.mock('../modules/cargos/subEstado.repo.js', () => ({ recalcularSubEstado: vi.fn() }))
vi.mock('../modules/notificaciones/notificarSgrasv.js', () => ({ notificarSgrasvYHijos: vi.fn() }))
vi.mock('../modules/dim-concursos-comun/etapa1.service.js', () => ({
  cargoDeSuspendidoANoVigenteTx: vi.fn(), rechazarCamposDeEtapa1: vi.fn(), CAMPOS_ETAPA1_CPH: [],
}))

const { patchDimConcursoCphService } = await import('../modules/dim-concursos-cph/dim-concursos-cph.service.js')

const ID = '11111111-1111-4111-8111-111111111111'
function concurso(cph: Record<string, unknown> = {}) {
  return {
    id: ID, tipo: 'cph', estado: 'activo', motivoOrigen: 'alta_por_baja', eeCreacion: null, eeBaja: 'EX-BAJA', eeConcurso: 'EX-1',
    codigoCargo: 'CPH-J-1',
    cph: { suspendido: false, pendienteAutorizacion: true, validado: false, ...cph },
  }
}
const datosHijo = () => db.dimConcursoCph.update.mock.calls[0]![0].data as Record<string, unknown>

beforeEach(() => {
  vi.clearAllMocks()
  db.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prismaMock))
  db.dimConcursoCph.update.mockImplementation(async ({ data }: { data: unknown }) => data)
  db.dimConcurso.findUnique.mockResolvedValue(concurso())
})

describe('patchDimConcursoCphService — pendienteAutorizacion', () => {
  it('un PATCH de etapa 2 (disposicion) no apaga pendienteAutorizacion', async () => {
    await patchDimConcursoCphService(ID, { disposicion: 'DI-1' } as never, 'u1')
    expect(datosHijo()).not.toHaveProperty('pendienteAutorizacion')
    expect(datosHijo().disposicion).toBe('DI-1')
  })
  it('un PATCH de etapa 1 sin cambio protegido sí lo apaga (comportamiento previo)', async () => {
    await patchDimConcursoCphService(ID, { ifAutorizacion: 'IF-9' } as never, 'u1')
    expect(datosHijo().pendienteAutorizacion).toBe(false)
  })
  it('un PATCH con pendienteAutorizacion explícito en false lo apaga', async () => {
    await patchDimConcursoCphService(ID, { pendienteAutorizacion: false } as never, 'u1')
    expect(datosHijo().pendienteAutorizacion).toBe(false)
  })
})
