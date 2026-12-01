import { describe, it, expect } from 'vitest'
import { parseFechaExcel } from '../shared/parseFechaExcel.js'

const iso = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null

describe('parseFechaExcel (B-19)', () => {
  it('1/2/2026 es 1 de febrero (nunca m/d)', () => {
    expect(iso(parseFechaExcel('1/2/2026 00:00:00'))).toBe('2026-02-01')
    expect(iso(parseFechaExcel('1/2/2026'))).toBe('2026-02-01')
  })
  it('25/11/2026 se parsea con día > 12', () => {
    expect(iso(parseFechaExcel('25/11/2026 00:00:00'))).toBe('2026-11-25')
  })
  it('número de serie de Excel', () => {
    expect(iso(parseFechaExcel(46054))).toBe('2026-02-01')
  })
  it('Date y ISO pasan sin cambios', () => {
    expect(iso(parseFechaExcel(new Date('2026-03-04T00:00:00Z')))).toBe('2026-03-04')
    expect(iso(parseFechaExcel('2026-01-31'))).toBe('2026-01-31')
  })
  it('vacío, inválido o inexistente devuelve null', () => {
    for (const v of [null, undefined, '', '  ', 'abc', '31/2/2026', '13/13/2026', new Date('x')]) {
      expect(parseFechaExcel(v)).toBeNull()
    }
  })
})
