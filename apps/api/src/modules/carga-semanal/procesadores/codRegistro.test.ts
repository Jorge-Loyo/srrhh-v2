import { describe, expect, it } from 'vitest'
import { normalizarCodRegistro } from './codRegistro.js'

describe('normalizarCodRegistro', () => {
  it('completa con cero los códigos de un dígito', () => {
    expect(normalizarCodRegistro('7')).toBe('07')
    expect(normalizarCodRegistro(7)).toBe('07')
  })
  it('deja igual los códigos válidos', () => {
    expect(normalizarCodRegistro('07')).toBe('07')
    expect(normalizarCodRegistro('37')).toBe('37')
    expect(normalizarCodRegistro(' 16t ')).toBe('16T')
    expect(normalizarCodRegistro('17B')).toBe('17B')
  })
  it('vacío o nulo da null', () => {
    expect(normalizarCodRegistro(null)).toBeNull()
    expect(normalizarCodRegistro('  ')).toBeNull()
  })
})
