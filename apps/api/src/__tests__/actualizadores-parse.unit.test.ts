import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { parsearCph, motivoOrigenCph, etapaCph, esOrigenSoloEtiqueta } from '../modules/actualizadores/concursos/parse-cph.js'
import { parsearCeetps, estadoCeetps } from '../modules/actualizadores/concursos/parse-ceetps.js'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx')

function libro(hojas: Record<string, unknown[][]>): Buffer {
  const wb = XLSX.utils.book_new()
  for (const [n, aoa] of Object.entries(hojas)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa, { cellDates: true }), n)
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', cellDates: true })
}

// Encabezados copiados de la hoja real (incluye salto de línea y espacio final).
const H_CPH = [
  'Usuario', 'DESCRIPCION EFECTOR', 'SIGLA', 'TIPO DE EFECTOR', 'TIPIFICADOR 1 (ORIGEN) ', 'ESTADO', 'SUB\nESTADO',
  'CAMBIO ESPECIALIDAD', 'CARGO BAJA', 'EE BAJA/ AMPLIACION', 'FECHA BAJA', 'ESCALAFON - 1', 'PUESTO- 1',
  'ESPECIALIDAD BAJA', 'EE CONCURSO', 'ESCALAFON - 2', 'PUESTO- 2', 'ESPECIALIDAD SOLICITADA -2',
  'ID CARGO', 'CARGOS 2.0', 'ETAPA TABLERO',
]
const filaCph = (o: Record<string, unknown>): unknown[] => H_CPH.map((h) => o[h] ?? null)

describe('parsearCph', () => {
  const buf = libro({
    'Base de Concursos': [
      H_CPH,
      filaCph({
        SIGLA: 'hgap', 'TIPIFICADOR 1 (ORIGEN) ': 'Bajas  2022', ESTADO: 'ACTIVO', 'SUB\nESTADO': 'A-AUTZN',
        'CAMBIO ESPECIALIDAD': 'SI', 'CARGO BAJA': ' 001020459-1 ', 'EE BAJA/ AMPLIACION': 'EX-2023-0030796210- -GCABA-HGAP',
        'FECHA BAJA': '19/7/2012', 'EE CONCURSO': 'EX-2023-31152561- -GCABA-DGAYDRH', 'ESCALAFON - 2': 'POF',
        'PUESTO- 2': 'MEDICO DE PLANTA', 'ESPECIALIDAD SOLICITADA -2': '-', 'ID CARGO': '-', 'CARGOS 2.0': 'CPH-P-006517',
        'ETAPA TABLERO': 'PARA DISPO',
      }),
      filaCph({
        SIGLA: 'HGAP', 'TIPIFICADOR 1 (ORIGEN) ': 'Mágico 2020', ESTADO: 'NO INICIADO', 'SUB\nESTADO': 'VACANTE',
        'EE CONCURSO': '#N/A', 'FECHA BAJA': 45156,
      }),
      filaCph({ SIGLA: 'HGAP', ESTADO: null }), // sin estado ni concurso: se ignora
    ],
    'Otra hoja': [['x'], ['y']],
  })

  it('lee solo Base de Concursos y normaliza campos', () => {
    const filas = parsearCph(buf)
    expect(filas).toHaveLength(2)
    const f = filas[0]
    expect(f).toMatchObject({
      origen: 'cph', hoja: 'Base de Concursos', filaOrigen: 2, sigla: 'HGAP', motivoOrigen: 'baja',
      origenDesconocido: false, idSialRolBaja: '001020459-1', eeBaja: '2023-30796210', eeConcurso: '2023-31152561',
      estado: 'activo', subEstado: 'a-autzn', cambioEspecialidad: true, etapa: 2, escalafon: 'POF',
      puestoSolicitado: 'MEDICO DE PLANTA', especialidadSolicitada: null, codigoSeguimiento: 'CPH-P-006517',
    })
    expect(f.fechaBaja?.toISOString()).toBe('2012-07-19T00:00:00.000Z')
  })

  it('origen desconocido y fecha como serie Excel', () => {
    const f = parsearCph(buf)[1]
    expect(f.origenDesconocido).toBe(true)
    expect(f.motivoOrigen).toBeNull()
    expect(f.eeConcurso).toBeNull()
    expect(f.estado).toBe('no_iniciado')
    expect(f.etapa).toBe(1)
    expect(f.fechaBaja?.toISOString()).toBe('2023-08-18T00:00:00.000Z')
  })

  it('falla con mensaje claro si falta la hoja', () => {
    expect(() => parsearCph(libro({ Otra: [['a']] }))).toThrow(/Base de Concursos/)
  })

  it('mapeo de origen documentado', () => {
    expect(motivoOrigenCph('Bajas 2025')).toBe('baja')
    expect(motivoOrigenCph('Ampliacion 2024')).toBe('ampliacion')
    expect(motivoOrigenCph('Obras 2023')).toBe('ampliacion')
    expect(motivoOrigenCph('Cobertura Dotacion 2025')).toBe('ampliacion')
    // Solo etiquetas (decisión 2026-12-04): el motivo sale de lo que declara el concurso, no de este valor.
    expect(motivoOrigenCph('CARGO POU')).toBeNull()
    expect(esOrigenSoloEtiqueta('CARGO POU')).toBe(true)
    expect(esOrigenSoloEtiqueta('Art. 48 2024')).toBe(true)
    expect(esOrigenSoloEtiqueta('Bajada Odoo')).toBe(true)
    expect(esOrigenSoloEtiqueta('Bajas 2025')).toBe(false)
    expect(motivoOrigenCph('???')).toBeNull()
  })

  it('etapa según sub estado y etapa tablero', () => {
    expect(etapaCph('a-caratulado', null)).toBe(1)
    expect(etapaCph('b-sorteo jur', null)).toBe(2)
    expect(etapaCph('e-orden de merito', null)).toBe(3)
    expect(etapaCph('f-ifacs', null)).toBe(4)
    expect(etapaCph('j-apto med', null)).toBe(5)
    expect(etapaCph('p-suspendido', 'VALID. VACAN')).toBe(1)
    expect(etapaCph('p-suspendido', 'EXAMEN')).toBe(2)
    expect(etapaCph(null, null)).toBeNull()
  })
})

const H_CEETPS = [
  'ESTADO CONCURSO', 'USUARIO', 'SIGLA EFECTOR', 'DESCRIPCION EFECTOR', 'TIPIFICADOR / OBRA / SERVICIO', 'EXPEDIENTE CONCURSO',
  'TIPIFICADOR', 'PUESTO SOLICITADO', 'EX BAJA/AMPLIACION', 'SIGLA', 'EFECTOR', 'CARGO', 'PUESTO BAJA', 'ESPECIALIDAD BAJA',
  'FECHA DE BAJA / AMPLIACION', 'SUB ESTADO',
]
const filaC = (o: Record<string, unknown>): unknown[] => H_CEETPS.map((h) => o[h] ?? null)
const grupos = H_CEETPS.map(() => 'CONCURSO')

describe('parsearCeetps', () => {
  const buf = libro({
    'ENFERMERIA 2.0': [
      grupos, H_CEETPS,
      filaC({
        'ESTADO CONCURSO': '2 - Autorizado', 'SIGLA EFECTOR': 'HGACA', 'TIPIFICADOR / OBRA / SERVICIO': '-',
        'EXPEDIENTE CONCURSO': 'EX-2024-00555-GCABA-HGACA', TIPIFICADOR: 'Alta x Baja', 'EX BAJA/AMPLIACION': 'EX-2020-18190919- -GCABA-DGAYDRH',
        CARGO: '001051626-1', 'PUESTO BAJA': 'Licenciado en Enfermeria', 'ESPECIALIDAD BAJA': 'Enfermeria', 'FECHA DE BAJA / AMPLIACION': '31/8/2019',
      }),
      filaC({ 'ESTADO CONCURSO': 'No Prospera', 'SIGLA EFECTOR': 'HGACA', TIPIFICADOR: 'Alta x Baja', 'EX BAJA/AMPLIACION': '---', CARGO: '--' }),
      filaC({ 'ESTADO CONCURSO': '', 'SIGLA EFECTOR': 'HGACA', 'EX BAJA/AMPLIACION': 'EX-2019-1-GCABA' }), // solo baja: se ignora
    ],
    'TECNICOS 2.0': [
      grupos, H_CEETPS,
      filaC({ 'ESTADO CONCURSO': '8 - Finalizado', 'SIGLA EFECTOR': 'HGAP', TIPIFICADOR: 'Ampliacion', 'EXPEDIENTE CONCURSO': '2023-9', 'EX BAJA/AMPLIACION': '2023-1' }),
      filaC({ 'ESTADO CONCURSO': '5 - INSAL', 'SIGLA EFECTOR': 'HGAP', TIPIFICADOR: 'No Hallado', 'EXPEDIENTE CONCURSO': '2023-10' }),
    ],
    'SERVICIOS 2.0': [grupos, H_CEETPS],
    Referencias: [['no se lee']],
  })

  it('lee las 3 hojas con encabezado en fila 2 e ignora las demás', () => {
    const filas = parsearCeetps(buf)
    expect(filas.map((f) => f.hoja)).toEqual(['ENFERMERIA 2.0', 'ENFERMERIA 2.0', 'TECNICOS 2.0', 'TECNICOS 2.0'])
    expect(filas[0]).toMatchObject({
      origen: 'ceetps', filaOrigen: 3, sigla: 'HGACA', estado: 'autorizado', etapa: 2, motivoOrigen: 'baja',
      eeConcurso: '2024-555', eeBaja: '2020-18190919', idSialRolBaja: '001051626-1',
      puestoBaja: 'Licenciado en Enfermeria', tipificadorObraServicio: null,
    })
    expect(filas[0].fechaBaja?.toISOString()).toBe('2019-08-31T00:00:00.000Z')
  })

  it("'No Prospera' => estado null con bandera y '-' como vacío", () => {
    const f = parsearCeetps(buf)[1]
    expect(f.noProspera).toBe(true)
    expect(f.estado).toBeNull()
    expect(f.eeBaja).toBeNull()
    expect(f.idSialRolBaja).toBeNull()
  })

  it('estados y orígenes', () => {
    const filas = parsearCeetps(buf)
    expect(filas[2]).toMatchObject({ estado: 'finalizado', motivoOrigen: 'ampliacion', etapa: 5 })
    expect(filas[3]).toMatchObject({ estado: 'activo', origenDesconocido: true, origenCrudo: 'No Hallado' })
    expect(estadoCeetps('7 - Dispo Designación').estado).toBe('activo')
    expect(estadoCeetps('').estado).toBeNull()
  })

  it('falla si falta una de las hojas', () => {
    expect(() => parsearCeetps(libro({ 'ENFERMERIA 2.0': [grupos, H_CEETPS] }))).toThrow(/TECNICOS 2\.0/)
  })
})

describe('q-desierto', () => {
  it('etapaCph de q-desierto es 1', () => {
    expect(etapaCph('q-desierto', null)).toBe(1)
  })
})
describe('parsearCph: rol en CARGO BAJA sobre una Ampliación (10/12/2026)', () => {
  const filas = parsearCph(libro({
    'Base de Concursos': [
      H_CPH,
      filaCph({ SIGLA: 'HGAJAF', 'TIPIFICADOR 1 (ORIGEN) ': 'Ampliacion 2024', ESTADO: 'NO INICIADO', 'CARGO BAJA': '001279392-5', 'EE BAJA/ AMPLIACION': 'EX-2026-52125137- -GCABA-HGAJAF' }),
      filaCph({ SIGLA: 'HGAZ', 'TIPIFICADOR 1 (ORIGEN) ': 'Ampliacion 2022', ESTADO: 'NO INICIADO', 'EE BAJA/ AMPLIACION': 'EX-2022-32630932- -GCABA-DGAYDRH' }),
    ],
  }))
  it('con rol de baja es baja, y el motivo queda como inferido', () => {
    expect(filas[0].motivoOrigen).toBe('baja')
    expect(filas[0].motivoInferido).toBe(true)
  })
  it('sin rol sigue siendo ampliación aunque tenga expediente', () => {
    expect(filas[1].motivoOrigen).toBe('ampliacion')
    expect(filas[1].motivoInferido).toBe(false)
  })
})
