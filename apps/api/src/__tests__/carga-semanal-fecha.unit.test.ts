import { describe, it, expect } from 'vitest'
import { parseFecha } from '../modules/carga-semanal/procesadores/fecha.js'

const iso = (v: unknown) => parseFecha(v)?.toISOString().slice(0, 10) ?? null

describe('parseFecha de Carga Semanal', () => {
  it('lee DD/MM/AAAA con hora: no invierte día y mes', () => {
    expect(iso('01/07/2026 0:00:00')).toBe('2026-07-01')
    expect(iso('10/12/1942 0:00:00')).toBe('1942-12-10')
  })

  it('no pierde las fechas con día mayor a 12', () => {
    expect(iso('23/07/2026 0:00:00')).toBe('2026-07-23')
    expect(iso('26/09/1961')).toBe('1961-09-26')
  })

  it('acepta día y mes de un dígito', () => {
    expect(iso('1/9/2026 0:00:00')).toBe('2026-09-01')
  })

  it('el centinela 01/01/4000 es "sin fecha"', () => {
    expect(iso('01/01/4000 0:00:00')).toBeNull()
    expect(iso('1/1/4000 0:00:00')).toBeNull()
    expect(iso(new Date(Date.UTC(4000, 0, 1)))).toBeNull()
  })

  it('rechaza fechas imposibles y formatos ambiguos', () => {
    expect(iso('31/02/2026')).toBeNull()
    expect(iso('07/23/2026')).toBeNull()
    expect(iso('23-07-2026')).toBeNull()
    expect(iso('sin dato')).toBeNull()
  })

  it('vacíos → null', () => {
    for (const v of [null, undefined, '', '   ']) expect(iso(v)).toBeNull()
  })

  it('celdas de fecha reales e ISO se respetan', () => {
    expect(iso(new Date(Date.UTC(2026, 6, 23)))).toBe('2026-07-23')
    expect(iso('2026-07-23')).toBe('2026-07-23')
  })
})
