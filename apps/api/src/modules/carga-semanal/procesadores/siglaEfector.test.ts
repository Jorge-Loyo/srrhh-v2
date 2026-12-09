import { describe, expect, it } from 'vitest'
import { normalizarSigla } from './siglaEfector.js'

describe('normalizarSigla', () => {
  it('unifica SSAME (dos S) con SSSAME', () => {
    expect(normalizarSigla('SSAME')).toBe('SSSAME')
    expect(normalizarSigla(' ssame ')).toBe('SSSAME')
    expect(normalizarSigla('SSSAME')).toBe('SSSAME')
  })
  it('deja igual el resto y vacío da null', () => {
    expect(normalizarSigla('HGACD')).toBe('HGACD')
    expect(normalizarSigla('DGESAME')).toBe('DGESAME')
    expect(normalizarSigla('')).toBeNull()
    expect(normalizarSigla(null)).toBeNull()
  })
})
