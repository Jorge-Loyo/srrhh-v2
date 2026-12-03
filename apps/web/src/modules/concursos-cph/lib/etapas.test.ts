import { describe, it, expect } from 'vitest'
import { etapaActual } from './etapas'

describe('etapaActual', () => {
  it('un desierto vuelve a "no iniciado": etapa 1', () => {
    expect(etapaActual('q-desierto')).toBe(1)
  })

  it('mantiene el resto de las etapas', () => {
    expect(etapaActual(null)).toBe(1)
    expect(etapaActual('a-caratulado')).toBe(1)
    expect(etapaActual('b-sorteo jur')).toBe(2)
    expect(etapaActual('d-examen publicado')).toBe(3)
    expect(etapaActual('G-INSAL')).toBe(4)
    expect(etapaActual('o-alta sial')).toBe(5)
  })
})
