import { describe, it, expect, vi, beforeEach } from 'vitest'

// M2/M3 (código del mapeo MSGC) y D11 (situación de revista normalizada) en los procesadores de carga.
const prismaMock = { dimMapeoCargo: { findMany: vi.fn() } }
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))

const { codigosMapeoPorRol, normalizarRevistaParaCarga } = await import('../modules/carga-semanal/procesadores/mapeo-msgc.js')

beforeEach(() => vi.clearAllMocks())

describe('codigosMapeoPorRol', () => {
  it('devuelve el código del mapeo solo para los id_sial_rol que figuran en él', async () => {
    prismaMock.dimMapeoCargo.findMany.mockResolvedValue([{ idSialRol: 'R1', codigoCargo: 'EG-00107' }])
    const m = await codigosMapeoPorRol(['R1', 'R2'])
    expect(m.get('R1')).toBe('EG-00107')
    expect(m.has('R2')).toBe(false)
    expect(prismaMock.dimMapeoCargo.findMany.mock.calls[0]![0].where).toMatchObject({ fuente: 'nominal', idSialRol: { in: ['R1', 'R2'] } })
  })
  it('omite los id_sial_rol con dos códigos distintos en el mapeo', async () => {
    prismaMock.dimMapeoCargo.findMany.mockResolvedValue([
      { idSialRol: 'R1', codigoCargo: 'A-1' }, { idSialRol: 'R1', codigoCargo: 'A-2' }, { idSialRol: 'R3', codigoCargo: 'B-1' },
    ])
    const m = await codigosMapeoPorRol(['R1', 'R3'])
    expect(m.has('R1')).toBe(false)
    expect(m.get('R3')).toBe('B-1')
  })
  it('sin ids no consulta', async () => {
    expect((await codigosMapeoPorRol([])).size).toBe(0)
    expect(prismaMock.dimMapeoCargo.findMany).not.toHaveBeenCalled()
  })
})

describe('normalizarRevistaParaCarga (D11)', () => {
  it.each([
    ['ACTIVO', 'activo'],
    ['Retención de Cargo', 'retencion de cargo'],
    ['RETENCION_DE_CARGO', 'retencion de cargo'],
    ['retencion-de-cargo', 'retencion de cargo'],
    ['  Comisión ', 'comision'],
    ['COMISION', 'comision'],
  ])('%s → %s', (entrada, esperado) => {
    expect(normalizarRevistaParaCarga(entrada)).toBe(esperado)
  })
  it('vacío o nulo → null', () => {
    expect(normalizarRevistaParaCarga(null)).toBeNull()
    expect(normalizarRevistaParaCarga('  ')).toBeNull()
  })
})
