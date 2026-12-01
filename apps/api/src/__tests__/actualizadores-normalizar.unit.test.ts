import { describe, it, expect } from 'vitest'
import {
  normTexto, normClave, normExpediente, normCuil, parseFecha, parseBool, sonIguales,
} from '../modules/actualizadores/concursos/normalizar.js'

describe('normTexto', () => {
  it('recorta y colapsa espacios', () => {
    expect(normTexto('  Hospital   General \n Agudos ')).toBe('Hospital General Agudos')
  })
  it.each(['-', '--', '---', '#N/A', '#REF!', '', '   '])('trata %j como vacío', (v) => {
    expect(normTexto(v)).toBeNull()
  })
  it('null/undefined => null y números => texto', () => {
    expect(normTexto(null)).toBeNull()
    expect(normTexto(undefined)).toBeNull()
    expect(normTexto(12)).toBe('12')
  })
})

describe('normClave', () => {
  it('sin acentos y en minúsculas', () => {
    expect(normClave('  CARDIOLOGÍA  Infantil ')).toBe('cardiologia infantil')
  })
})

describe('normExpediente', () => {
  it('quita sufijo y ceros', () => {
    expect(normExpediente('EX-2013-03597974- -MGEYA-DGAYDRH')).toBe('2013-3597974')
    expect(normExpediente('EX-2023-30796210- -GCABA-HGAP')).toBe('2023-30796210')
    expect(normExpediente('ee-2024-00012-GCABA')).toBe('2024-12')
  })
  it('acepta AAAA-número y formato EE/número/efector/año', () => {
    expect(normExpediente('2024-0012')).toBe('2024-12')
    expect(normExpediente('EE/27628585/HGACA/2019')).toBe('2019-27628585')
  })
  it('vacíos => null', () => {
    expect(normExpediente('---')).toBeNull()
  })
})

describe('normCuil', () => {
  it('11 dígitos sin guiones', () => {
    expect(normCuil('27-12625101-2')).toBe('27126251012')
    expect(normCuil('123')).toBeNull()
    expect(normCuil('-')).toBeNull()
  })
})

describe('parseFecha', () => {
  it('Date de celda', () => {
    expect(parseFecha(new Date('2023-08-18T00:00:00.000Z'))?.toISOString()).toBe('2023-08-18T00:00:00.000Z')
  })
  it('serie Excel', () => {
    expect(parseFecha(45156)?.toISOString()).toBe('2023-08-18T00:00:00.000Z')
  })
  it('d/m/aaaa con y sin hora', () => {
    expect(parseFecha('5/8/2005')?.toISOString()).toBe('2005-08-05T00:00:00.000Z')
    expect(parseFecha('18/08/2023 10:30:15')?.toISOString()).toBe('2023-08-18T00:00:00.000Z')
  })
  it('fuera de rango o inválida => null', () => {
    expect(parseFecha('31/02/2023')).toBeNull()
    expect(parseFecha(new Date('1899-12-30T00:00:00.000Z'))).toBeNull()
    expect(parseFecha('01/01/2300')).toBeNull()
    expect(parseFecha('texto')).toBeNull()
    expect(parseFecha('-')).toBeNull()
  })
})

describe('parseBool', () => {
  it('SI/NO y booleanos', () => {
    expect(parseBool('SI')).toBe(true)
    expect(parseBool('NO')).toBe(false)
    expect(parseBool(true)).toBe(true)
    expect(parseBool('')).toBeNull()
    expect(parseBool('001734717-3')).toBeNull()
  })
})

describe('sonIguales', () => {
  it('ignora diferencias solo de formato', () => {
    expect(sonIguales('sub_estado', 'A-CARATULADO ', 'a-caratulado')).toBe(true)
    expect(sonIguales('ee_concurso', 'EX-2023-0031-GCABA-HGAP', '2023-31')).toBe(true)
    expect(sonIguales('fecha_baja', new Date('2023-08-18T00:00:00.000Z'), '18/8/2023')).toBe(true)
    expect(sonIguales('etapa', 2, '2')).toBe(true)
    expect(sonIguales('especialidad_solicitada', 'Cardiología', 'CARDIOLOGIA')).toBe(true)
  })
  it('detecta diferencias reales', () => {
    expect(sonIguales('ee_concurso', '2023-31', '2023-32')).toBe(false)
    expect(sonIguales('fecha_baja', '18/8/2023', '19/8/2023')).toBe(false)
    expect(sonIguales('estado', 'activo', 'finalizado')).toBe(false)
  })
})
