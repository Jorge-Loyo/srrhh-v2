import { describe, it, expect } from 'vitest'
import { paramsBandeja } from './useBandejaGestionDim'

describe('paramsBandeja', () => {
  it('manda Etapa y Etiquetas al servidor', () => {
    expect(paramsBandeja({ etapa: 3, etiquetaIds: 'a,b' })).toMatchObject({ etapa: 3, etiquetaIds: 'a,b' })
  })
})
