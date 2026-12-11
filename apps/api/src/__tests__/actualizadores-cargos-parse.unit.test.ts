import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { parsearSeguimientoCargos } from '../modules/actualizadores/cargos/parse-excel.js'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx')
function libro(hojas: Record<string, unknown[][]>): Buffer {
  const wb = XLSX.utils.book_new()
  for (const [n, aoa] of Object.entries(hojas)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), n)
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}
const H = [
  'Código de Cargo', 'Código de Registro', 'Carrera', 'Sigla', 'Nombre del cargo', 'Tipo', 'Estado', 'Situación',
  'Literal Puesto', 'Sigla ', 'CUIL / Expediente', 'ID SIAL Rol', 'Situación de revista del ocupante', 'Acrónimo',
  'Bloque', 'Código anterior', 'Apellido y nombre (control)',
]
const GRUPOS = ['CARGO', 'INFORMACIÓN DEL CARGO']
const fila = (o: Record<string, unknown>): unknown[] => H.map((h) => o[h] ?? null)
const H_RET = ['ID SIAL (cargo retenido)', 'Código de cargo', 'Acrónimo', 'Sigla', 'Nombre del cargo', 'Puesto', 'Especialidad', 'Repartición', 'CUIL del titular']

describe('parsearSeguimientoCargos', () => {
  const buf = libro({
    'NOMINAL DE CARGOS': [
      GRUPOS,
      H,
      fila({ 'Código de Cargo': 'CPH-P-00086', 'Código de Registro': '37', Sigla: 'CSMA', Estado: 'Vigente', Situación: 'Ocupado',
        'Sigla ': 'OTRA', 'CUIL / Expediente': '27-36118329-6', 'ID SIAL Rol': '001638804-2', 'Situación de revista del ocupante': 'Retención de cargo',
        Acrónimo: 'CPH-P', 'Apellido y nombre (control)': 'GALANTE, NATALIA' }),
      fila({ 'Código de Cargo': 'CPH-P-00087', Sigla: 'CSMA', Estado: 'Vigente', Situación: 'Vacante', Bloque: 'Concurso', 'Código anterior': 'CPH-P-00001' }),
      fila({ Sigla: 'X' }), // sin código: se descarta
    ],
    Retenciones: [
      ['Cargos retenidos...'],
      H_RET,
      ['001013363-1', 'CPH-SD-00005', 'CPH-SD', 'HGACA', 'Sub-Director', 'SUB-DIRECTOR (03)', 'CIRUGIA', 'Hospital', '20131566647'],
    ],
  })

  it('mapea columnas por nombre, toma la primera Sigla y normaliza id, cuil y revista', () => {
    const r = parsearSeguimientoCargos(buf)
    expect(r.cargos).toHaveLength(2)
    const a = r.cargos[0]!
    expect(a).toMatchObject({
      codigo: 'CPH-P-00086', codigoRegistro: '37', sigla: 'CSMA', estado: 'Vigente', situacion: 'Ocupado',
      idSialRol: '001638804-2', cuil: '27361183296', revista: 'retencion de cargo', acronimo: 'CPH-P', fila: 3,
    })
  })

  it('las filas sin ID SIAL Rol quedan con idSialRol null', () => {
    const b = parsearSeguimientoCargos(buf).cargos[1]!
    expect(b.idSialRol).toBeNull()
    expect(b).toMatchObject({ bloque: 'Concurso', codigoAnterior: 'CPH-P-00001', revista: null })
  })

  it('lee la hoja Retenciones', () => {
    const r = parsearSeguimientoCargos(buf)
    expect(r.retenciones).toEqual([{
      idSialRol: '001013363-1', codigo: 'CPH-SD-00005', acronimo: 'CPH-SD', sigla: 'HGACA', puesto: 'SUB-DIRECTOR (03)', cuilTitular: '20131566647',
    }])
    expect(r.avisos).toEqual([])
  })

  it('sin hoja Retenciones solo agrega un aviso', () => {
    const r = parsearSeguimientoCargos(libro({ 'NOMINAL DE CARGOS': [GRUPOS, H, fila({ 'Código de Cargo': 'A-1', Sigla: 'S', Estado: 'Vigente', Situación: 'Vacante' })] }))
    expect(r.cargos).toHaveLength(1)
    expect(r.retenciones).toEqual([])
    expect(r.avisos[0]).toMatch(/Retenciones/)
  })

  it('falta la hoja NOMINAL DE CARGOS', () => {
    expect(() => parsearSeguimientoCargos(libro({ Otra: [['x']] }))).toThrow(/NOMINAL DE CARGOS/)
  })

  it('falta una columna obligatoria', () => {
    const sinId = H.filter((h) => h !== 'ID SIAL Rol')
    expect(() => parsearSeguimientoCargos(libro({ 'NOMINAL DE CARGOS': [GRUPOS, sinId] }))).toThrow(/ID SIAL Rol/)
  })
})
