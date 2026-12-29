import { describe, expect, it, vi } from 'vitest'
vi.mock('../../shared/prisma.js', () => ({ prisma: {} }))
import { cargaHorariaEnfermeria } from '../../dominio/gestiones/documentos.js'
const base = { codigoRegistro: '87', codigoCargo: null, puesto: 'enfermero profesional', especialidad: null }
describe('cargaHorariaEnfermeria', () => {
  it('ENF-ATP- es ATP 18 hs', () => expect(cargaHorariaEnfermeria({ ...base, codigoCargo: 'ENF-ATP-00012' })).toEqual({ horas: 18, regimen: 'ATP' }))
  it('ENF- es ATC 35 hs', () => expect(cargaHorariaEnfermeria({ ...base, codigoCargo: 'ENF-10131' })).toEqual({ horas: 35, regimen: 'ATC' }))
  it('la especialidad manda sobre el código', () =>
    expect(cargaHorariaEnfermeria({ ...base, codigoCargo: 'ENF-10131', especialidad: 'Enfermeros ATP' })).toEqual({ horas: 18, regimen: 'ATP' }))
  it('las jefaturas ENF-J- no llevan', () => expect(cargaHorariaEnfermeria({ ...base, codigoCargo: 'ENF-J-00001' })).toBeNull())
  it('sin código, un puesto de enfermería es ATC', () => expect(cargaHorariaEnfermeria(base)).toEqual({ horas: 35, regimen: 'ATC' }))
  it('fuera de la carrera 87 no lleva', () => expect(cargaHorariaEnfermeria({ ...base, codigoRegistro: '85' })).toBeNull())
  it('un camillero de la 87 sin código no lleva', () => expect(cargaHorariaEnfermeria({ ...base, puesto: 'camillero' })).toBeNull())
})
