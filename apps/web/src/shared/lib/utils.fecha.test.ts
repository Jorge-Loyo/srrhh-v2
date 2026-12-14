import { describe, it, expect } from 'vitest'
import { fechaCorta, nombrePersona } from './utils'

describe('fechaCorta', () => {
  it('pasa de ISO a dd/mm/aaaa sin correr el día por la zona horaria', () => {
    expect(fechaCorta('2026-11-08')).toBe('08/11/2026')
    expect(fechaCorta('2026-11-08T00:00:00.000Z')).toBe('08/11/2026')
  })
  it('sin fecha muestra un guion', () => {
    expect(fechaCorta(null)).toBe('—')
    expect(fechaCorta(undefined)).toBe('—')
  })
})

describe('nombrePersona con el formato del padrón', () => {
  it('separa la coma y no deja todo en mayúsculas', () => {
    expect(nombrePersona('ABACA,LEILA INGRID')).toBe('Abaca, Leila Ingrid')
  })
})
