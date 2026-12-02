import { describe, it, expect } from 'vitest'
import { posicionesDeFilas } from './filasDiagrama'

describe('posicionesDeFilas', () => {
  it('cada fila empieza debajo de la anterior, según su altura real', () => {
    expect(posicionesDeFilas([132, 147], 60)).toEqual([0, 192, 399])
  })
  it('sin filas previas, la única posición es el origen', () => {
    expect(posicionesDeFilas([], 60)).toEqual([0])
  })
})
