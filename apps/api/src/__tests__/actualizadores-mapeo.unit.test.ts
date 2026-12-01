import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire } from 'node:module'

const dimMapeoCargo = { deleteMany: vi.fn(), createMany: vi.fn() }
const tx = { dimMapeoCargo }
const $queryRaw = vi.fn()
vi.mock('../shared/prisma.js', () => ({
  prisma: { $transaction: vi.fn(async (fn: any) => fn(tx)), $queryRaw },
}))

const XLSX = createRequire(import.meta.url)('xlsx')
const { leerMapeoCargo, cargarMapeoCargo, informeDiscrepancias } = await import('../modules/actualizadores/mapeo-cargo.service.js')

function libro(conTraza = true): Buffer {
  const wb = XLSX.utils.book_new()
  const nominal = [
    ['INFORMACIÓN DE CARGOS'],
    ['Código de Cargo', 'Código de Registro', 'Carrera', 'Sigla', 'Nombre', 'Tipo', 'Planta', 'Estado', 'Situación', 'Literal Puesto', 'Repartición', 'Sigla ', 'CUIL / Expediente', 'ID SIAL Rol'],
    ['AS-00001', '25', 'x', 'S', 'n', 't', null, 'Vigente', 'Ocupado', 'l', 'r', 'S', '2737', '001697752-3'],
    ['AS-00001', '25', 'x', 'S', 'n', 't', null, 'Vigente', 'Ocupado', 'l', 'r', 'S', '2737', '001697752-3'],
    ['AS-00002', '25', 'x', 'S', 'n', 't', null, 'Vigente', 'Vacante', 'l', 'r', 'S', '-', '-'],
  ]
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(nominal), 'NOMINAL DE CARGOS')
  if (conTraza) {
    const traza = [
      ['Solapa', 'Fila', 'Expediente', 'Sigla', 'Puesto', 'Especialidad', 'Estado', 'Sub estado', 'Tipificador', 'CUIL', 'Destino', 'Acrónimo', 'Universo', 'Motivo', 'Código de cargo'],
      ['CPH POF', 2, 'EX-2023-13363437- -GCABA-', 'H', 'P', 'E', 'ACTIVO', 'L', 'AXB', null, 'Concurso', 'CPH-P', 'U', 'M', 'CPH-P-10676'],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(traza), 'Traza concursos')
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}

beforeEach(() => vi.clearAllMocks())

describe('leerMapeoCargo', () => {
  it('lee nominal (sin duplicados ni filas sin ID SIAL) y traza con expediente normalizado', () => {
    const filas = leerMapeoCargo(libro())
    expect(filas).toEqual([
      { codigoCargo: 'AS-00001', idSialRol: '001697752-3', expediente: null, fuente: 'nominal' },
      { codigoCargo: 'CPH-P-10676', idSialRol: null, expediente: '2023-13363437', fuente: 'traza' },
    ])
  })

  it('la hoja de traza es opcional', () => {
    expect(leerMapeoCargo(libro(false))).toHaveLength(1)
  })

  it('falla en español si falta la hoja nominal', () => {
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['x']]), 'Otra')
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
    expect(() => leerMapeoCargo(buf)).toThrow(/NOMINAL DE CARGOS/)
  })
})

describe('cargarMapeoCargo', () => {
  it('reemplaza el contenido: deleteMany y luego createMany', async () => {
    const r = await cargarMapeoCargo(libro())
    expect(r).toEqual({ filas: 2, nominal: 1, traza: 1 })
    expect(dimMapeoCargo.deleteMany).toHaveBeenCalledTimes(1)
    expect(dimMapeoCargo.createMany).toHaveBeenCalledTimes(1)
    expect(dimMapeoCargo.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(dimMapeoCargo.createMany.mock.invocationCallOrder[0])
  })
})

describe('informeDiscrepancias', () => {
  it('devuelve filas y total sin corregir nada', async () => {
    $queryRaw.mockResolvedValueOnce([{ idSialRol: '1', codigoMapeo: 'A', codigoActividad: 'B', cuil: '2' }]).mockResolvedValueOnce([{ total: 7n }])
    const r = await informeDiscrepancias({ limit: 10, offset: 0 })
    expect(r.total).toBe(7)
    expect(r.data).toHaveLength(1)
  })
})
