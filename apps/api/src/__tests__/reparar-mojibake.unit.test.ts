import { describe, it, expect } from 'vitest'
import { repararMojibake } from '../shared/repararMojibake.js'
describe('repararMojibake', () => {
  it('vuelve a armar los acentos mal codificados', () => {
    expect(repararMojibake('Ciudad AutÃ³noma de Buenos Aires')).toBe('Ciudad Autónoma de Buenos Aires')
    expect(repararMojibake('PeÃ±a 3Â°"A" MarÃ\u00ADa GÃ¼emes')).toBe('Peña 3°"A" María Güemes')
    expect(repararMojibake('MUÃ‘IZ Ã“RDEN Ã‰XITO')).toBe('MUÑIZ ÓRDEN ÉXITO')
  })
  it('no cambia un texto correcto ni las partes correctas', () => {
    expect(repararMojibake('Raulet 88 Ciudad Autónoma')).toBe('Raulet 88 Ciudad Autónoma')
    expect(repararMojibake('3Â°"A" Ciudad Autónoma')).toBe('3°"A" Ciudad Autónoma')
    expect(repararMojibake(null)).toBeNull()
  })
  it('"Ã?": Á al comienzo de la palabra, Í en el medio', () => {
    expect(repararMojibake('General Ã?lvarez 450')).toBe('General Álvarez 450')
    expect(repararMojibake('RODRÃ?GUEZ PEÑA')).toBe('RODRÍGUEZ PEÑA')
    expect(repararMojibake('Ã?ngel DÃ?AZ')).toBe('Ángel DÍAZ')
  })
  it('lo irrecuperable queda como está', () => {
    expect(repararMojibake('Calle Beltran 1866 CAÃ@')).toBe('Calle Beltran 1866 CAÃ@')
  })
})
