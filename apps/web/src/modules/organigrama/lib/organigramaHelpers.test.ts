import { describe, it, expect } from 'vitest'
import { etiquetaSituacion } from './organigramaHelpers'

describe('etiquetaSituacion', () => {
  it('muestra la retención de cargo en texto legible, venga como venga', () => {
    expect(etiquetaSituacion('retencion_de_cargo')).toBe('retención de cargo')
    expect(etiquetaSituacion('retencion de cargo')).toBe('retención de cargo')
    expect(etiquetaSituacion('Retencion de Cargo')).toBe('retención de cargo')
  })
  it('deja el resto en minúscula y sin guiones bajos', () => {
    expect(etiquetaSituacion('Comision')).toBe('comisión')
    expect(etiquetaSituacion('licencia_especial')).toBe('licencia especial')
  })
})
