import { describe, it, expect } from 'vitest'
import { paramsBandeja } from './useBandejaGestionDim'

describe('paramsBandeja', () => {
  it('manda Etapa y Etiquetas al servidor', () => {
    expect(paramsBandeja({ etapa: 3, etiquetaIds: 'a,b' })).toMatchObject({ etapa: 3, etiquetaIds: 'a,b' })
  })

  it('manda Sub-estado y Tipo de cargo, también "Ejecución" (false)', () => {
    expect(paramsBandeja({ subEstado: 'f-ifacs', conduccion: false })).toMatchObject({ subEstado: 'f-ifacs', conduccion: 'false' })
    expect(paramsBandeja({})).not.toHaveProperty('conduccion')
  })

  it('manda Persona del orden de mérito y Validado, también en "false"', () => {
    expect(paramsBandeja({ personaOm: false, validado: true })).toMatchObject({ personaOm: 'false', validado: 'true' })
    expect(paramsBandeja({})).not.toHaveProperty('validado')
  })

  it('manda "Con documentación faltante"', () => {
    expect(paramsBandeja({ conFaltantes: true })).toMatchObject({ conFaltantes: 'true' })
  })
})
