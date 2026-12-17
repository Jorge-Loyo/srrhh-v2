import { describe, expect, it } from 'vitest'
import { motivosBajaPara, OPCIONES_MOTIVO_BAJA } from './bajasHelpers'

describe('motivosBajaPara', () => {
  it('alta por baja no ofrece retención ni reubicación y conserva el resto', () => {
    const m = motivosBajaPara('Alta por Baja')
    expect(m).not.toContain('Retención de Cargo')
    expect(m).not.toContain('Reubicación')
    expect(m).toEqual(expect.arrayContaining(['Renuncia', 'Cese de Cargo', 'Defunción', 'Jubilación', 'Cesantía', 'Jubilación Ordinaria', 'Exoneración', 'Cese']))
  })
  it('los otros orígenes no cambian', () => {
    expect(motivosBajaPara('Retención de Cargo')).toEqual(OPCIONES_MOTIVO_BAJA)
    expect(motivosBajaPara('')).toEqual(OPCIONES_MOTIVO_BAJA)
  })
})
