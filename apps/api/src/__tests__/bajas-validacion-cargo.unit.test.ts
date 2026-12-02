import { describe, it, expect, vi, beforeEach } from 'vitest'

// Auditoría Sprint 31 S3 (G-J4/G-J6): consistencia baja ↔ cargo, sub_estado del
// cargo tras generar concurso desde una baja y Cobertura de Dotación 37/23.
const prismaMock = {
  cargo: { findUnique: vi.fn() },
  hospital: { findUnique: vi.fn() },
  persona: { findUnique: vi.fn() },
  baja: { findUnique: vi.fn() },
  ocupacion: { count: vi.fn() },
  concursoCph: { findFirst: vi.fn() },
  concursoCeetps: { findFirst: vi.fn() },
  $transaction: vi.fn(),
}
const createConcursoTx = vi.fn()
const recalcularSubEstadoCargo = vi.fn()
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
vi.mock('../modules/concursos/concursos.service.js', () => ({ createConcursoTx }))
// B-17/B-24: la baja con concurso también crea el dim_concurso; acá solo se verifica que se invoque.
const crearDimConcursoDesdeBaja = vi.fn(async () => null)
vi.mock('../modules/dim-incidencias/dim-incidencias.service.js', () => ({ crearDimConcursoDesdeBaja }))
vi.mock('../modules/cargos/subEstado.repo.js', () => ({ recalcularSubEstado: vi.fn(), recalcularSubEstadoCargo }))

const { validarBajaContraCargo, createBajaService, updateBajaService } = await import('../modules/bajas/bajas.service.js')

const cargo = (over: Record<string, unknown> = {}) => ({
  id: 'c1', estado: 'vigente', hospitalId: 'h1', literalPuesto: 'MEDICO',
  codigoRegistro: { codigo: '37' }, ...over,
})
const datos = (over: Record<string, unknown> = {}) => ({ hospitalId: 'h1', tieneOcupanteVigente: false, ...over })
const bodyBase = { cargoId: 'c1', hospitalId: 'h1', generaConcurso: true, motivoConcurso: 'cobertura_dotacion' }

// tx mínimo: create/update/findUnique de baja y update de cargo.
const tx = {
  baja: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn() },
  cargo: { update: vi.fn(), findUnique: vi.fn(async () => ({ codigo: 'MED-001' })) },
}

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.cargo.findUnique.mockResolvedValue(cargo())
  prismaMock.hospital.findUnique.mockResolvedValue({ id: 'h1' })
  prismaMock.ocupacion.count.mockResolvedValue(0)
  prismaMock.concursoCph.findFirst.mockResolvedValue(null)
  prismaMock.concursoCeetps.findFirst.mockResolvedValue(null)
  prismaMock.$transaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
  tx.baja.create.mockResolvedValue({ id: 'b1' })
  tx.baja.update.mockResolvedValue({ id: 'b1' })
  tx.baja.findUnique.mockResolvedValue({ id: 'b1' })
})

describe('validarBajaContraCargo', () => {
  it('rechaza hospital distinto al del cargo', () => {
    expect(() => validarBajaContraCargo(cargo(), datos({ hospitalId: 'h2' }))).toThrow(/hospital/)
  })
  it('cobertura acepta carreras 37 y 23 vacantes', () => {
    for (const codigo of ['37', '23']) {
      expect(() => validarBajaContraCargo(cargo({ codigoRegistro: { codigo } }),
        datos({ generaConcurso: true, motivoConcurso: 'cobertura_dotacion' }))).not.toThrow()
    }
  })
  it('cobertura rechaza otras carreras, sin carrera, ocupados y no vigentes', () => {
    const d = datos({ generaConcurso: true, motivoConcurso: 'cobertura_dotacion' })
    expect(() => validarBajaContraCargo(cargo({ codigoRegistro: { codigo: '87' } }), d)).toThrow(/37 y 23/)
    expect(() => validarBajaContraCargo(cargo({ codigoRegistro: null }), d)).toThrow(/37 y 23/)
    expect(() => validarBajaContraCargo(cargo(), { ...d, tieneOcupanteVigente: true })).toThrow(/vacantes/)
    expect(() => validarBajaContraCargo(cargo({ estado: 'validacion_vacante' }), d)).toThrow(/vigentes/)
  })
  it('otros motivos no exigen carrera 37/23 ni vacante', () => {
    expect(() => validarBajaContraCargo(cargo({ codigoRegistro: { codigo: '87' } }),
      datos({ generaConcurso: true, motivoConcurso: 'alta_por_baja', tieneOcupanteVigente: true }))).not.toThrow()
  })
})

describe('createBajaService', () => {
  it('no crea bajas en estado anulada', async () => {
    await expect(createBajaService({ ...bodyBase, estado: 'anulada' } as never, 'u1')).rejects.toThrow(/anulada/)
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })
  it('rechaza concurso si el cargo ya tiene uno abierto', async () => {
    prismaMock.concursoCph.findFirst.mockResolvedValue({ id: 'x' })
    await expect(createBajaService({ ...bodyBase, motivoConcurso: 'alta_por_baja' } as never, 'u1')).rejects.toThrow(/concurso abierto/)
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })
  it('cobertura sobre cargo ocupado se rechaza antes de abrir transacción', async () => {
    prismaMock.ocupacion.count.mockResolvedValue(1)
    await expect(createBajaService(bodyBase as never, 'u1')).rejects.toThrow(/vacantes/)
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })
  it('cobertura carrera 23 vacante: crea el concurso y recalcula el sub_estado del cargo', async () => {
    prismaMock.cargo.findUnique.mockResolvedValue(cargo({ codigoRegistro: { codigo: '23' } }))
    await createBajaService(bodyBase as never, 'u1')
    expect(createConcursoTx).toHaveBeenCalledTimes(1)
    expect(createConcursoTx.mock.calls[0]![1].motivoConcurso).toBe('cobertura_dotacion')
    expect(recalcularSubEstadoCargo).toHaveBeenCalledWith(tx, 'c1')
    expect(tx.baja.update).toHaveBeenCalledWith({ where: { id: 'b1' }, data: { estado: 'confirmada' } })
    expect(crearDimConcursoDesdeBaja).toHaveBeenCalledTimes(1)
  })
  it('borrador no valida concurso ni toca el cargo', async () => {
    prismaMock.concursoCph.findFirst.mockResolvedValue({ id: 'x' })
    await createBajaService({ ...bodyBase, estado: 'resolucion_a_la_firma' } as never, 'u1')
    expect(createConcursoTx).not.toHaveBeenCalled()
    expect(tx.cargo.update).not.toHaveBeenCalled()
  })
})

describe('updateBajaService', () => {
  beforeEach(() => {
    prismaMock.baja.findUnique.mockResolvedValue({
      id: 'b1', estado: 'resolucion_a_la_firma', cargoId: 'c1', hospitalId: 'h1',
      generaConcurso: true, fechaBaja: new Date('2026-12-01T00:00:00Z'), motivo: null, eeBaja: null, especialidad: null,
    })
  })
  it('PATCH con estado anulada se rechaza (existe /anular)', async () => {
    await expect(updateBajaService('b1', { estado: 'anulada' } as never, 'u1')).rejects.toThrow(/anular/)
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })
  it('confirmar con concurso recalcula el sub_estado del cargo', async () => {
    await updateBajaService('b1', { estado: 'confirmada', generaConcurso: true, motivoConcurso: 'alta_por_baja' } as never, 'u1')
    expect(createConcursoTx).toHaveBeenCalledTimes(1)
    expect(recalcularSubEstadoCargo).toHaveBeenCalledWith(tx, 'c1')
  })
  it('confirmar con concurso rechaza si ya hay uno abierto', async () => {
    prismaMock.concursoCeetps.findFirst.mockResolvedValue({ id: 'x' })
    await expect(updateBajaService('b1', { estado: 'confirmada', generaConcurso: true } as never, 'u1')).rejects.toThrow(/concurso abierto/)
  })
})
