import { describe, it, expect, vi, beforeEach } from 'vitest'
import { concursoDim } from './ceetpsDim.fixture.js'

// Declarar desierto en CEETPS (espejo de CPH, 21/12/2026): archiva la ronda en dim_concurso_desierto,
// borra inscriptos y jurado, deja la hija limpia en k-desierto y el concurso en no_iniciado / etapa 1.

let concurso: ReturnType<typeof concursoDim>
const dimConcurso = {
  findUnique: vi.fn(async () => concurso),
  update: vi.fn(),
}
const dimConcursoCeetps = { update: vi.fn() }
const dimConcursoDesierto = { count: vi.fn(), create: vi.fn() }
const dimInscriptoCeetps = { findMany: vi.fn(), deleteMany: vi.fn() }
const dimMiembroJuradoCeetps = { findMany: vi.fn(), deleteMany: vi.fn() }
const tx = { dimConcurso, dimConcursoCeetps, dimConcursoDesierto, dimInscriptoCeetps, dimMiembroJuradoCeetps }
vi.mock('../shared/prisma.js', () => ({
  prisma: { ...tx, $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
}))
vi.mock('../modules/concursos-ceetps/dim/respuestaModulo.js', async (orig) => ({
  ...(await orig<object>()),
  respuestaModulo: vi.fn(async (id: string) => ({ id })),
}))

const { declararDesiertoCeetpsService } = await import('../modules/concursos-ceetps/desierto.service.js')

const body = { dispoDesierta: 'DISPO 99/2026', fechaDispoDesierta: '2026-12-01', observaciones: 'sin aptos' }

beforeEach(() => {
  vi.clearAllMocks()
  concurso = concursoDim({ etapa: 3 }, { subEstado: 'b2-inscripcion ex', dispoLlamado: 'DI-1', inscriptoReservadoId: 'i1' })
  dimConcursoDesierto.count.mockResolvedValue(1)
  dimInscriptoCeetps.findMany.mockResolvedValue([{ id: 'i1', apellido: 'PEREZ' }, { id: 'i2', apellido: 'GOMEZ' }])
  dimMiembroJuradoCeetps.findMany.mockResolvedValue([{ id: 'm1', rol: 'titular' }])
})

describe('declararDesiertoCeetpsService', () => {
  it('archiva la ronda (nroRonda = anteriores + 1) con los inscriptos y el jurado', async () => {
    await declararDesiertoCeetpsService('ce1', body, 'u1')
    const data = dimConcursoDesierto.create.mock.calls[0][0].data
    expect(data).toMatchObject({ concursoId: 'ce1', nroRonda: 2, dispoDesierta: 'DISPO 99/2026', qInscriptos: 2, registradoPorId: 'u1' })
    expect(data.datos.inscriptos).toHaveLength(2)
    expect(data.datos.jurado).toHaveLength(1)
  })

  it('deja la hija limpia en k-desierto y el concurso en no_iniciado, etapa 1', async () => {
    await declararDesiertoCeetpsService('ce1', body, 'u1')
    expect(dimConcursoCeetps.update.mock.calls[0][0]).toMatchObject({
      where: { concursoId: 'ce1' },
      data: { subEstado: 'k-desierto', dispoLlamado: null, inscriptoReservadoId: null, insalRechazados: [], dispoDesierta: 'DISPO 99/2026' },
    })
    expect(dimConcurso.update.mock.calls[0][0]).toMatchObject({ where: { id: 'ce1' }, data: { estado: 'no_iniciado', etapa: 1 } })
  })

  it('borra los inscriptos y el jurado de la ronda archivada, y solo los de ese concurso', async () => {
    await declararDesiertoCeetpsService('ce1', body, 'u1')
    expect(dimInscriptoCeetps.deleteMany).toHaveBeenCalledWith({ where: { concursoId: 'ce1' } })
    expect(dimMiembroJuradoCeetps.deleteMany).toHaveBeenCalledWith({ where: { concursoId: 'ce1' } })
  })

  it('si falla el alta del archivo no borra ni limpia nada', async () => {
    dimConcursoDesierto.create.mockRejectedValueOnce(new Error('boom'))
    await expect(declararDesiertoCeetpsService('ce1', body, 'u1')).rejects.toThrow('boom')
    expect(dimInscriptoCeetps.deleteMany).not.toHaveBeenCalled()
    expect(dimMiembroJuradoCeetps.deleteMany).not.toHaveBeenCalled()
    expect(dimConcursoCeetps.update).not.toHaveBeenCalled()
    expect(dimConcurso.update).not.toHaveBeenCalled()
  })

  it('409 si el concurso está finalizado', async () => {
    concurso = concursoDim({ estado: 'finalizado', etapa: 5 })
    await expect(declararDesiertoCeetpsService('ce1', body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
    expect(dimConcursoDesierto.create).not.toHaveBeenCalled()
  })

  it('409 si todavía está en la etapa 1', async () => {
    concurso = concursoDim({ etapa: 1, estado: 'no_iniciado' }, { subEstado: 'a-caratulado' })
    await expect(declararDesiertoCeetpsService('ce1', body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
    expect(dimConcursoDesierto.create).not.toHaveBeenCalled()
  })

  it('409 si es un concurso hermano (los datos son los del principal)', async () => {
    concurso = concursoDim({ etapa: 3, concursoPrincipalId: 'otro' })
    await expect(declararDesiertoCeetpsService('ce1', body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
    expect(dimConcursoDesierto.create).not.toHaveBeenCalled()
  })

  it('409 si es un cargo nuevo sin autorizar', async () => {
    concurso = concursoDim({ etapa: 3, motivoOrigen: 'nuevo_cargo', eeCreacion: null })
    await expect(declararDesiertoCeetpsService('ce1', body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
    expect(dimConcursoDesierto.create).not.toHaveBeenCalled()
  })
})
