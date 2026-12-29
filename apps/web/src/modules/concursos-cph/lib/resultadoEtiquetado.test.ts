import { describe, it, expect } from 'vitest'
import { resultadoEtiquetado } from './resultadoEtiquetado'

describe('resultadoEtiquetado', () => {
  it('es éxito solo si se aplicó a todos', () => {
    expect(resultadoEtiquetado('SAME', 2, 2)).toEqual({ ok: true, texto: 'Etiqueta "SAME" aplicada a 2 concurso(s)' })
  })
  it('si no se aplicó a ninguno es error, y avisa cuando es por permiso', () => {
    expect(resultadoEtiquetado('SAME', 0, 2, 403)).toEqual({ ok: false, texto: 'No se aplicó la etiqueta "SAME": no tenés permiso para etiquetar' })
  })
  it('si se aplicó a parte es error y dice cuántos faltaron', () => {
    expect(resultadoEtiquetado('SAME', 1, 3, 500)).toEqual({ ok: false, texto: 'Etiqueta "SAME" aplicada a 1 de 3 concurso(s): fallaron 2' })
  })
})
