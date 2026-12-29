import { describe, it, expect, vi, beforeEach } from 'vitest'
// Declarar desierto sobre dim_*: guarda la ronda y deja el concurso limpio en q-desierto.
const fn = () => vi.fn()
const db = {
  dimConcurso: { findUnique: fn(), update: fn() },
  dimConcursoCph: { update: fn() },
  dimConcursoDesierto: { count: fn(), create: fn() },
  cargo: { findFirst: fn(), update: fn() },
  $transaction: fn(),
}
vi.mock('../shared/prisma.js', () => ({ prisma: db }))
vi.mock('../modules/autorizaciones/autorizaciones.service.js', () => ({}))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../dominio/notificaciones/crear.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../modules/tareas/tareas.service.js', () => ({ cerrarTareasDeConcurso: vi.fn() }))
vi.mock('../dominio/tareas/pendientes.js', () => ({ cerrarTareasDeConcurso: vi.fn() }))
vi.mock('../dominio/cargos/subEstado.repo.js', () => ({ recalcularSubEstado: vi.fn() }))
vi.mock('../dominio/notificaciones/notificarSgrasv.js', () => ({ notificarSgrasvYHijos: vi.fn() }))
vi.mock('../dominio/concursos/etapa1.service.js', () => ({
  cargoDeSuspendidoANoVigenteTx: vi.fn(), rechazarCamposDeEtapa1: vi.fn(), CAMPOS_ETAPA1_CPH: [],
}))
const { declararDesiertoDimCphService } = await import('../modules/dim-concursos-cph/dim-concursos-cph.service.js')
const ID = '11111111-1111-4111-8111-111111111111'
const body = { dispoDesierta: 'DI-99', fechaDispoDesierta: '2026-05-01', observaciones: 'sin postulantes' }
function concurso(over: Record<string, unknown> = {}) {
  return {
    id: ID, tipo: 'cph', estado: 'activo', motivoOrigen: 'alta_por_baja', eeCreacion: null, codigoCargo: null,
    cph: {
      sorteoJurado: new Date('2026-01-12'), disposicion: 'DI-1', fechaInscDesde: new Date('2026-02-01'), fechaInscHasta: new Date('2026-02-10'),
      fechaExamen: new Date('2026-03-01'), fechaOrdenMerito: null, qInscriptos: 4, eeDesignacion: null, cargaDocumentacion: null,
      fechaAptoMedico: null, fechaIte: null, proyectoResolucion: null, resoALaFirma: null, resolucionDesignacion: null,
      fechaResolucion: null, cargoSial: null,
    },
    ...over,
  }
}
beforeEach(() => {
  vi.clearAllMocks()
  db.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(db))
  db.dimConcursoDesierto.count.mockResolvedValue(1)
  db.dimConcursoCph.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => data)
})
describe('declararDesiertoDimCphService', () => {
  it('guarda la ronda con lo vigente y deja el hijo limpio en q-desierto', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(concurso())
    const r = await declararDesiertoDimCphService(ID, body, 'u1')
    expect(db.dimConcursoDesierto.create.mock.calls[0][0].data).toMatchObject({
      concursoId: ID, nroRonda: 2, dispoDesierta: 'DI-99', disposicion: 'DI-1', qInscriptos: 4, registradoPorId: 'u1', observaciones: 'sin postulantes',
    })
    expect(db.dimConcurso.update).toHaveBeenCalledWith({ where: { id: ID }, data: { estado: 'no_iniciado', etapa: 1 } })
    expect(r).toMatchObject({
      subEstado: 'q-desierto', suspendido: false, disposicion: null, fechaInscDesde: null, fechaExamen: null, qInscriptos: null,
      inscripcionCerrada: false, presentadosConfirmados: false, ordenMeritoConfirmado: false, fechaCierreInscripcion: null,
      saltoOmAt: null, saltoOmIntegranteId: null, inscriptoReservadoId: null,
      insalAceptado: null, insalRechazados: [], ifacs: null, fechaIfacs: null, insal: null, fechaInsal: null,
    })
  })
  it('nuevo cargo sin autorizar → 409 sin escribir', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(concurso({ motivoOrigen: 'nuevo_cargo', eeCreacion: null }))
    await expect(declararDesiertoDimCphService(ID, body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
    expect(db.dimConcursoDesierto.create).not.toHaveBeenCalled()
  })
  it('finalizado → 409', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(concurso({ estado: 'finalizado' }))
    await expect(declararDesiertoDimCphService(ID, body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
})
