import { describe, it, expect, vi, beforeEach } from 'vitest'

// B-17: Alta por Baja con concurso escribe solo dim_concurso (+ cph/ceetps). El mock expone SOLO
// modelos dim*: cualquier acceso a baja/cargo/concurso (legacy) lanza.
const dim = {
  dimCargos: { findUnique: vi.fn() },
  dimGestionables: { findUnique: vi.fn() },
  dimConcurso: { findFirst: vi.fn(), create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  dimConcursoCph: { create: vi.fn() },
  dimConcursoCeetps: { create: vi.fn() },
}
const LEGACY = ['baja', 'cargo', 'concurso', 'concursoCph', 'ocupacion', 'persona', 'hospital']
const prismaMock: Record<string, unknown> = new Proxy(dim as Record<string, unknown>, {
  get(target, prop: string) {
    if (LEGACY.includes(prop)) throw new Error(`acceso a modelo legacy: ${prop}`)
    if (prop === '$transaction') return async (cb: (tx: unknown) => unknown) => cb(prismaMock)
    return target[prop]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))

const { altaPorBajaService, actualizarCamposBajaConcursoService } = await import(
  '../modules/dim-incidencias/dim-incidencias.service.js'
)

const cargo = { codigoCargo: 'CPH-00010', efector: 'HGAIP', codigoRegistro: '37', tipoCargoid: 5, especialidadId: 9 }
const body = {
  codigoCargo: 'CPH-00010',
  motivoConcurso: 'alta_por_baja' as const,
  fechaBaja: '2026-12-01',
  eeBaja: 'EX-2026-1-GCABA',
  docRespaldatoria: 'doc.pdf',
  fechaPaseParalelo: '2026-12-05',
  partida: '1234',
  cargaHoraria: 30,
  tipoBaja: 'Renuncia',
  motivo: 'Jubilación',
  observaciones: 'obs',
}

beforeEach(() => {
  vi.clearAllMocks()
  dim.dimCargos.findUnique.mockResolvedValue(cargo)
  dim.dimGestionables.findUnique.mockResolvedValue({ codigoRegistro: '37', tipoConcurso: 'CPH' })
  dim.dimConcurso.findFirst.mockResolvedValue(null)
  dim.dimConcurso.create.mockResolvedValue({ id: 'c1', tipo: 'cph' })
})

describe('altaPorBajaService (B-17)', () => {
  it('crea dimConcurso + dimConcursoCph para una carrera CPH, con fecha_baja y ee_baja', async () => {
    const r = await altaPorBajaService(body)
    expect(r).toMatchObject({ id: 'c1' })
    const data = dim.dimConcurso.create.mock.calls[0]![0].data
    expect(data).toMatchObject({
      tipo: 'cph', motivoOrigen: 'alta_por_baja', efector: 'HGAIP', codigoRegistro: '37',
      tipoCargoid: 5, especialidadId: 9, codigoCargo: 'CPH-00010', eeBaja: 'EX-2026-1-GCABA',
      docRespaldatoria: 'doc.pdf', partidaPresupuestaria: '1234', cargaHoraria: 30, tipoBaja: 'Renuncia',
    })
    expect(data.fechaPaseParalelo).toEqual(new Date('2026-12-05'))
    expect(data.observaciones).toContain('Jubilación')
    expect(data.observaciones).toContain('obs')
    expect(dim.dimConcursoCph.create).toHaveBeenCalledWith({ data: { concursoId: 'c1', fechaBaja: new Date('2026-12-01') } })
    expect(dim.dimConcursoCeetps.create).not.toHaveBeenCalled()
  })

  it('crea dimConcursoCeetps cuando la carrera es ceetps', async () => {
    dim.dimGestionables.findUnique.mockResolvedValue({ codigoRegistro: '37', tipoConcurso: 'CEETPS' })
    dim.dimConcurso.create.mockResolvedValue({ id: 'c2', tipo: 'ceetps' })
    await altaPorBajaService(body)
    expect(dim.dimConcurso.create.mock.calls[0]![0].data.tipo).toBe('ceetps')
    expect(dim.dimConcursoCeetps.create).toHaveBeenCalledWith({ data: { concursoId: 'c2', fechaBaja: new Date('2026-12-01') } })
    expect(dim.dimConcursoCph.create).not.toHaveBeenCalled()
  })

  it('400 cuando la carrera no tiene tipoConcurso', async () => {
    dim.dimGestionables.findUnique.mockResolvedValue({ codigoRegistro: '37', tipoConcurso: null })
    await expect(altaPorBajaService(body)).rejects.toMatchObject({ statusCode: 400 })
    expect(dim.dimConcurso.create).not.toHaveBeenCalled()
  })

  it('404 cuando el codigoCargo no existe', async () => {
    dim.dimCargos.findUnique.mockResolvedValue(null)
    await expect(altaPorBajaService(body)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('409 cuando el cargo ya tiene un concurso abierto', async () => {
    dim.dimConcurso.findFirst.mockResolvedValue({ id: 'previo' })
    await expect(altaPorBajaService(body)).rejects.toMatchObject({ statusCode: 409 })
    expect(dim.dimConcurso.findFirst.mock.calls[0]![0].where).toMatchObject({
      codigoCargo: 'CPH-00010', estado: { not: 'finalizado' },
    })
    expect(dim.dimConcurso.create).not.toHaveBeenCalled()
  })
})

describe('actualizarCamposBajaConcursoService (B-17)', () => {
  it('404 si el concurso no existe', async () => {
    dim.dimConcurso.findUnique.mockResolvedValue(null)
    await expect(actualizarCamposBajaConcursoService('x', { docRespaldatoria: 'a' })).rejects.toMatchObject({ statusCode: 404 })
  })

  it('actualiza docRespaldatoria y fechaPaseParalelo', async () => {
    dim.dimConcurso.findUnique.mockResolvedValue({ id: 'c1' })
    dim.dimConcurso.update.mockResolvedValue({ id: 'c1' })
    await actualizarCamposBajaConcursoService('c1', { docRespaldatoria: 'a.pdf', fechaPaseParalelo: '2026-12-10' })
    expect(dim.dimConcurso.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { docRespaldatoria: 'a.pdf', fechaPaseParalelo: new Date('2026-12-10') },
    })
  })
})
