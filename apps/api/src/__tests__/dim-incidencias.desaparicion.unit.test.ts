import { describe, it, expect, vi, beforeEach } from 'vitest'
// B-13: desaparición sin baja compara solo sesiones con Cargos_salud y consulta en lotes.
const prismaMock = {
  dimCargaSesion: { findMany: vi.fn() },
  dimCargaPadronSnapshot: { findMany: vi.fn() },
  dimPuestos: { findMany: vi.fn() },
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
const { getDesaparicionSinBajaService } = await import('../modules/dim-incidencias/dim-incidencias.service.js')

const f = (n: string) => ({ filename: n })
const sesiones = [
  { id: 'bajas', tipo: 'bajas_salud', fechaArchivo: null, finalizadoAt: new Date('2026-03-03'), archivos: [f('Bajas_salud_0303.xlsx')] },
  { id: 'multi', tipo: 'bajas_salud', fechaArchivo: null, finalizadoAt: new Date('2026-03-02'), archivos: [f('Bajas_salud_0302.xlsx'), f('Cargos_salud_0302.xlsx')] },
  { id: 'cargos', tipo: 'cargos_salud', fechaArchivo: null, finalizadoAt: new Date('2026-03-01'), archivos: [f('Cargos_salud_0301.xlsx')] },
]
const IDS = Array.from({ length: 70000 }, (_, i) => String(i))

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.dimCargaSesion.findMany.mockResolvedValue(sesiones)
  prismaMock.dimCargaPadronSnapshot.findMany.mockImplementation(async ({ where }: any) =>
    where.sesionId === 'cargos'
      ? IDS.map((idSialRol) => ({ idSialRol, cuil: null, apellidoNombre: null, codigoRegistro: '37', litCodReg: null }))
      : [])
  prismaMock.dimPuestos.findMany.mockResolvedValue([])
})

describe('getDesaparicionSinBajaService (B-13)', () => {
  it('compara solo las dos últimas sesiones que incluyen un archivo Cargos_salud', async () => {
    const r: any = await getDesaparicionSinBajaService({ page: 1, limit: 50 } as never)
    const consultadas = prismaMock.dimCargaPadronSnapshot.findMany.mock.calls.map((c) => c[0].where.sesionId)
    expect(consultadas).toEqual(['multi', 'cargos'])
    expect(r.sesiones.actual.id).toBe('multi')
    expect(r.sesiones.anterior.id).toBe('cargos')
  })

  it('nunca pasa más de 10000 ids en un mismo `in` a dim_puestos', async () => {
    const r: any = await getDesaparicionSinBajaService({ page: 1, limit: 50, efector: 'HGAIP' } as never)
    const largos = prismaMock.dimPuestos.findMany.mock.calls.map((c) => c[0].where.idSialRol.in.length)
    expect(largos.length).toBeGreaterThan(0)
    expect(Math.max(...largos)).toBeLessThanOrEqual(10000)
    expect(r.total).toBe(0)
  })

  it('con menos de dos sesiones con Cargos_salud devuelve la forma vacía', async () => {
    prismaMock.dimCargaSesion.findMany.mockResolvedValue([sesiones[0]])
    const r: any = await getDesaparicionSinBajaService({ page: 1, limit: 50 } as never)
    expect(r).toMatchObject({ rows: [], total: 0, pages: 0 })
  })
})
