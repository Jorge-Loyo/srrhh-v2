import { describe, expect, it } from 'vitest'
import { nombrePersona } from './utils'

describe('nombrePersona', () => {
  it('mayúscula inicial en cada palabra y el resto en minúscula', () => {
    expect(nombrePersona('ABACA,LEILA INGRID')).toBe('Abaca, Leila Ingrid')
    expect(nombrePersona('FLOREZ CABEZA, Jesus Alberto')).toBe('Florez Cabeza, Jesus Alberto')
    expect(nombrePersona('  pérez   GÓMEZ ,  maría  ')).toBe('Pérez Gómez, María')
  })
  it('respeta apellidos compuestos con guion y vacío da cadena vacía', () => {
    expect(nombrePersona('GARCIA-LOPEZ, ANA')).toBe('Garcia-Lopez, Ana')
    expect(nombrePersona(null)).toBe('')
  })
})
