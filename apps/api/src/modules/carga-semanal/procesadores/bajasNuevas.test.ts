import { describe, expect, it } from 'vitest'
import { cargosQuePasanAVacante, filtrarBajasNuevas } from './bajasNuevas.js'

describe('filtrarBajasNuevas', () => {
  it('deja solo los puestos cuya actividad se cerró en esta carga', () => {
    const filas = [{ idSialRol: 'a' }, { idSialRol: 'b' }, { idSialRol: 'c' }]
    expect(filtrarBajasNuevas(filas, new Set(['b']))).toEqual([{ idSialRol: 'b' }])
  })
})

describe('cargosQuePasanAVacante', () => {
  const cargos = [
    { codigoCargo: 'ocupado', estado: 'Vigente', subEstado: 'Ocupado' },
    { codigoCargo: 'ya-vacante', estado: 'Vigente', subEstado: 'Vacante' },
    { codigoCargo: 'no-vigente', estado: 'No vigente', subEstado: null },
    { codigoCargo: 'otro-ocupante', estado: 'Vigente', subEstado: 'Ocupado' },
    { codigoCargo: 'base-protegida', estado: 'Vigente', subEstado: 'Ocupado' },
  ]
  it('solo pasa a vacante el cargo ocupado sin otro ocupante', () => {
    expect(cargosQuePasanAVacante(cargos, new Set(['otro-ocupante']), new Set(['base-protegida']))).toEqual(['ocupado'])
  })
})
