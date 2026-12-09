import { describe, expect, it } from 'vitest'
import { bajaSinCubrir, cargosQuePasanAVacante, filtrarBajasNuevas } from './bajasNuevas.js'

describe('bajaSinCubrir', () => {
  const estados = new Map<string, string | null>([['A', 'Vigente'], ['B', 'No vigente'], ['C', 'En validación']])
  it('sin cubrir si el cargo no tiene ocupante y no está No vigente', () => {
    expect(bajaSinCubrir('A', estados, new Set())).toBe(true)
    expect(bajaSinCubrir('C', estados, new Set())).toBe(true)
  })
  it('cubierta si otro ocupa el cargo; descartada si está No vigente', () => {
    expect(bajaSinCubrir('A', estados, new Set(['A']))).toBe(false)
    expect(bajaSinCubrir('B', estados, new Set())).toBe(false)
  })
  it('sin código de cargo queda sin cubrir', () => {
    expect(bajaSinCubrir(null, estados, new Set())).toBe(true)
  })
})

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
