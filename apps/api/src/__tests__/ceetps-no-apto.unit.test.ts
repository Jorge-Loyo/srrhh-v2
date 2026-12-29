import { describe, it, expect, vi, beforeEach } from 'vitest'
import { concursoDim } from './ceetpsDim.fixture.js'

// Etapa 5: "No apto" guarda el historial del candidato, lo excluye del orden de
// mérito y deja la Etapa 5 en blanco. Además: el PATCH rechaza fechas fuera de orden.
// Sobre dim_* (CEETPS_MODULO_SOBRE_DIM.md): el historial va a dim_designacion_historial_ceetps
// y el sub-estado se recalcula con la regla de dim (D1).

// Base simulada con estado: los update se aplican al concurso, así el recálculo ve lo guardado.
let concurso: ReturnType<typeof concursoDim>
const dimConcurso = {
  findUnique: vi.fn(async () => concurso),
  update: vi.fn(async ({ data }: { data: object }) => Object.assign(concurso, data)),
}
const dimConcursoCeetps = {
  update: vi.fn(async ({ data }: { data: object }) => Object.assign(concurso.ceetps, data)),
}
const dimInscriptoCeetps = { findUnique: vi.fn(), count: vi.fn() }
const dimDesignacionHistorialCeetps = { create: vi.fn(), findMany: vi.fn() }
const tx = { dimConcurso, dimConcursoCeetps, dimInscriptoCeetps, dimDesignacionHistorialCeetps }
vi.mock('../shared/prisma.js', () => ({
  prisma: { ...tx, $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
}))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({
  crearNotificacion: vi.fn(),
}))
vi.mock('../dominio/notificaciones/crear.js', () => ({
  crearNotificacion: vi.fn(),
}))
// La forma de la respuesta se prueba aparte: acá interesa lo que se guarda.
vi.mock('../modules/concursos-ceetps/dim/respuestaModulo.js', async (orig) => ({
  ...(await orig<object>()),
  respuestaModulo: vi.fn(async (id: string) => ({ id })),
}))

const { registrarNoAptoCeetpsService, patchConcursoCeetpsService } =
  await import('../modules/concursos-ceetps/concursos-ceetps.service.js')

function etapa5(hija: Record<string, unknown> = {}, padre: Record<string, unknown> = {}) {
  return concursoDim(
    { etapa: 5, ...padre },
    {
      subEstado: 'g-expediente desig',
      codigoSial: null,
      inscriptoReservadoId: 'i1',
      insalRechazados: ['i0'],
      designadoRefCuil: '20111111112',
      designadoRefNombre: 'PEREZ, ANA',
      designadoFechaDesde: new Date('2026-06-20'),
      expedienteDesignacion: 'EX-1',
      fechaAptoMedico: new Date('2026-07-10'),
      numeroAptoMedico: 'NO-123',
      proyectoResolucion: true,
      dispoDesignacion: 'DI-9',
      fechaDispoDesignacion: new Date('2026-07-20'),
      fechaIfacs: new Date('2026-06-01'),
      fechaInsal: new Date('2026-06-15'),
      ...hija,
    },
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  concurso = etapa5()
  dimInscriptoCeetps.findUnique.mockResolvedValue({
    id: 'i1',
    apellido: 'PEREZ',
    nombre: 'ANA',
    cuil: '20111111112',
  })
})

describe('registrarNoAptoCeetpsService', () => {
  it('guarda el historial, excluye al candidato y limpia la Etapa 5', async () => {
    await registrarNoAptoCeetpsService('ce1')
    const hist = dimDesignacionHistorialCeetps.create.mock.calls[0][0].data
    expect(hist).toMatchObject({
      concursoId: 'ce1',
      inscriptoId: 'i1',
      apellidoNombre: 'PEREZ, ANA',
      motivo: 'no_apto',
      numeroNota: 'NO-123',
    })
    expect(hist.datos).toMatchObject({
      dispoDesignacion: 'DI-9',
      estadoApto: 'NO APTO',
      fechaInsal: '2026-06-15',
    })
    const upd = dimConcursoCeetps.update.mock.calls[0][0].data as Record<string, unknown>
    expect(upd).toMatchObject({
      inscriptoReservadoId: null,
      insalRechazados: ['i0', 'i1'],
      dispoDesignacion: null,
      fechaAptoMedico: null,
      proyectoResolucion: null,
      fechaInsal: null,
      designadoRefCuil: null,
      designadoFechaDesde: null,
      personaDesignadaId: null,
    })
    expect(upd.fechaIfacs).toBeUndefined() // IFACS es del concurso: se conserva
    // D1: sin INSAL vuelve a la etapa 4; el sub-estado se guarda con el vocabulario de dim.
    expect(concurso.ceetps.subEstado).toBe('e-ifacs')
  })

  it('409 si el padrón ya enganchó un ID SIAL', async () => {
    concurso = etapa5({ codigoSial: '123' })
    await expect(registrarNoAptoCeetpsService('ce1')).rejects.toThrow(/ID SIAL/)
    expect(dimDesignacionHistorialCeetps.create).not.toHaveBeenCalled()
  })

  it('409 si no hay candidato propuesto', async () => {
    concurso = etapa5({ inscriptoReservadoId: null, designadoRefNombre: null })
    await expect(registrarNoAptoCeetpsService('ce1')).rejects.toThrow(/No hay un candidato/)
  })

  it('409 si el concurso está finalizado', async () => {
    concurso = etapa5({}, { estado: 'finalizado' })
    await expect(registrarNoAptoCeetpsService('ce1')).rejects.toThrow(/finalizado/)
  })
})

describe('patchConcursoCeetpsService — orden de fechas', () => {
  it('rechaza (400) una fecha anterior a un paso previo', async () => {
    await expect(
      patchConcursoCeetpsService('ce1', { fechaAptoMedico: '2026-06-10' }, 'u1'),
    ).rejects.toThrow(/no puede ser anterior a «Fecha INSAL»/)
    expect(dimConcursoCeetps.update).not.toHaveBeenCalled()
  })

  it('acepta una fecha igual o posterior', async () => {
    await patchConcursoCeetpsService('ce1', { fechaAptoMedico: '2026-06-15' }, 'u1')
    expect(dimConcursoCeetps.update).toHaveBeenCalledWith({
      where: { concursoId: 'ce1' },
      data: { fechaAptoMedico: new Date('2026-06-15') },
    })
  })
})
