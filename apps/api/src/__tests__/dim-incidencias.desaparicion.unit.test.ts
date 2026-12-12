import { describe, it, expect, vi, beforeEach } from 'vitest'
// Desaparición sin baja: compara solo sesiones con Cargos_salud, solo filas del padrón (no las de Bajas Salud) y
// excluye a quien tiene baja (archivo de Bajas, baja semanal o Bajas SIAL) o mandato vencido.
const prismaMock = {
  dimCargaSesion: { findMany: vi.fn() },
  dimPuestos: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
const { getDesaparicionSinBajaService } = await import('../modules/dim-incidencias/dim-incidencias.service.js')
const f = (n: string) => ({ filename: n })
const sesiones = [
  { id: 'bajas', tipo: 'bajas_salud', fechaArchivo: null, finalizadoAt: new Date('2026-03-03'), archivos: [f('Bajas_salud_0303.xlsx')] },
  { id: 'multi', tipo: 'bajas_salud', fechaArchivo: null, finalizadoAt: new Date('2026-03-02'), archivos: [f('Bajas_salud_0302.xlsx'), f('Cargos_salud_0302.xlsx')] },
  { id: 'cargos', tipo: 'cargos_salud', fechaArchivo: null, finalizadoAt: new Date('2026-03-01'), archivos: [f('Cargos_salud_0301.xlsx')] },
]
const fila = (i: number) => ({ idSialRol: `R${i}`, cuil: null, apellidoNombre: null, codigoRegistro: '37', litCodReg: null, cargoHasta: null })
beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.dimCargaSesion.findMany.mockResolvedValue(sesiones)
  prismaMock.$queryRaw.mockResolvedValue(Array.from({ length: 120 }, (_, i) => fila(i)))
  prismaMock.dimPuestos.findMany.mockResolvedValue([])
})
describe('getDesaparicionSinBajaService', () => {
  it('compara las dos últimas sesiones con Cargos_salud, solo filas del padrón y sin bajas', async () => {
    const r: any = await getDesaparicionSinBajaService({ page: 1, limit: 50 } as never)
    expect(r.sesiones.actual.id).toBe('multi')
    expect(r.sesiones.anterior.id).toBe('cargos')
    const q = prismaMock.$queryRaw.mock.calls[0][0]
    expect(q.values).toEqual(expect.arrayContaining(['multi', 'cargos']))
    const sql = q.strings.join('?')
    expect(sql).toContain("origen = 'cargos_salud'")
    expect(sql).toContain("b.origen = 'bajas_salud'")
    expect(sql).toContain('bajas_exist IS NOT NULL')
    expect(sql).toContain('baja_sial_registros')
    expect(sql).toContain('an.cargo_hasta IS NULL OR an.cargo_hasta >=')
  })
  it('pagina y solo trae de dim_puestos los ids de la página', async () => {
    const r: any = await getDesaparicionSinBajaService({ page: 2, limit: 50 } as never)
    expect(r.total).toBe(120)
    expect(r.rows).toHaveLength(50)
    expect(prismaMock.dimPuestos.findMany.mock.calls[0][0].where.idSialRol.in).toHaveLength(50)
  })
  it('con menos de dos sesiones con Cargos_salud devuelve la forma vacía', async () => {
    prismaMock.dimCargaSesion.findMany.mockResolvedValue([sesiones[0]])
    const r: any = await getDesaparicionSinBajaService({ page: 1, limit: 50 } as never)
    expect(r).toMatchObject({ rows: [], total: 0, pages: 0 })
  })
})
