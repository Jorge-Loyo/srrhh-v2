import { describe, it, expect, vi, beforeEach } from 'vitest'

// Consultas de las pestañas "Jurados" y "Órdenes de mérito" de CPH. Solo hay modelos dim_*:
// si el código toca una tabla vieja, el mock no la tiene y la prueba falla.
const db = {
  dimSorteoJuradoCph: { findMany: vi.fn() },
  dimOrdenMeritoCph: { findMany: vi.fn() },
}
vi.mock('../shared/prisma.js', () => ({ prisma: db }))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../modules/tareas/tareas.service.js', () => ({ cerrarTareasDeConcurso: vi.fn() }))
vi.mock('../modules/cargos/subEstado.repo.js', () => ({ recalcularSubEstado: vi.fn() }))
vi.mock('../modules/notificaciones/notificarSgrasv.js', () => ({ notificarSgrasvYHijos: vi.fn() }))

const { listDimJuradosVigentesService } = await import('../modules/dim-concursos-cph/dim-sorteoJurado.service.js')
const { listDimOrdenesMeritoVigentesService } = await import('../modules/dim-concursos-cph/dim-omSalto.service.js')

const integrante = (over: Record<string, unknown> = {}) => ({ id: 'i', designado: false, anulado: false, ...over })

beforeEach(() => vi.clearAllMocks())

describe('pestaña Jurados', () => {
  it('pide el nombre del hospital del concurso de origen', async () => {
    db.dimSorteoJuradoCph.findMany.mockResolvedValue([])
    await listDimJuradosVigentesService()
    const { include } = db.dimSorteoJuradoCph.findMany.mock.calls[0]![0]
    expect(include.concurso.select.concurso.select.efectorRel).toEqual({ select: { nombre: true } })
  })
})

describe('pestaña Órdenes de mérito', () => {
  it('pide solo las vigentes, cuenta disponibles y descarta las agotadas', async () => {
    db.dimOrdenMeritoCph.findMany.mockResolvedValue([
      { id: 'con-gente', integrantes: [integrante(), integrante({ designado: true }), integrante({ anulado: true })] },
      { id: 'agotada', integrantes: [integrante({ designado: true })] },
    ])

    const res = await listDimOrdenesMeritoVigentesService()

    expect(res.map((o) => [o.id, o.disponibles])).toEqual([['con-gente', 1]])
    const { where } = db.dimOrdenMeritoCph.findMany.mock.calls[0]![0]
    expect(where.estado).toEqual({ in: ['vigente', 'prorrogada'] })
    expect(where.OR).toEqual([{ fechaVencimiento: { gte: expect.any(Date) } }, { fechaProrroga: { gte: expect.any(Date) } }])
  })
})
