import { describe, it, expect, vi } from 'vitest'
vi.mock('../shared/prisma.js', () => ({ prisma: {} }))
const { puestoParaDocumento } = await import('../modules/dim-gestiones-concurso/dim-gestiones-concurso.service.js')
describe('puesto en los documentos de inicio', () => {
  it('conducción: sin el nivel y con la repartición', () => {
    expect(puestoParaDocumento('jefe division (04)', 'div anatomia patologica')).toBe('Jefe de División - Div anatomia patologica')
    expect(puestoParaDocumento('JEFE DIVISION (04)', 'div anatomia patologica')).toBe('Jefe de División - Div anatomia patologica')
    expect(puestoParaDocumento('sub-director (03)', 'subdireccion medica')).toBe('Subdirector - Subdireccion medica')
    expect(puestoParaDocumento('jefe seccion (06)', null)).toBe('Jefe de Sección')
  })
  it('los demás puestos quedan como están', () => {
    expect(puestoParaDocumento('Médico de planta', 'div clinica')).toBe('Médico de planta')
    expect(puestoParaDocumento(null, 'x')).toBeNull()
  })
})
