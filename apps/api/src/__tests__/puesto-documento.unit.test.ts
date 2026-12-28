import { describe, it, expect, vi } from 'vitest'
vi.mock('../shared/prisma.js', () => ({ prisma: {} }))
const { puestoParaDocumento, codigoBaseDeReemplazo } = await import('../modules/dim-gestiones-concurso/dim-gestiones-concurso.service.js')
describe('puesto en los documentos de inicio', () => {
  it('conducción: con su nivel y la repartición', () => {
    expect(puestoParaDocumento('jefe division (04)', 'div anatomia patologica')).toBe('Jefe de División (04) - Div anatomia patologica')
    expect(puestoParaDocumento('JEFE DIVISION (04)', 'div anatomia patologica')).toBe('Jefe de División (04) - Div anatomia patologica')
    expect(puestoParaDocumento('sub-director (03)', 'subdireccion medica')).toBe('Subdirector (03) - Subdireccion medica')
    expect(puestoParaDocumento('jefe departamento (02)', null)).toBe('Jefe de Departamento (02)')
  })
  it('los demás puestos quedan como están', () => {
    expect(puestoParaDocumento('Médico de planta', 'div clinica')).toBe('Médico de planta')
    expect(puestoParaDocumento(null, 'x')).toBeNull()
  })
  it('un reemplazo toma la repartición de su cargo base', () => {
    expect(codigoBaseDeReemplazo('CPH-J-POF-01635-TTR')).toBe('CPH-J-POF-01635')
    expect(codigoBaseDeReemplazo('R-CPH-G-03771')).toBe('CPH-G-03771')
    expect(codigoBaseDeReemplazo('TTR-ENF-J-00400')).toBe('ENF-J-00400')
    expect(codigoBaseDeReemplazo('CPH-J-POF-01635')).toBe('CPH-J-POF-01635')
  })
})
