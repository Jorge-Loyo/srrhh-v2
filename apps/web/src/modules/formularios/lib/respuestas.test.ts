import { describe, expect, it } from 'vitest'
import type { DefinicionFormulario } from '../definiciones/tipos'
import { respuestasParaEnviar, validarFormulario } from './respuestas'
import { supervisionConcursos2026 } from '../definiciones/supervisionConcursos2026'

const def: DefinicionFormulario = {
  slug: 'x', titulo: 'X', descripcion: '',
  secciones: [{
    titulo: 'S',
    preguntas: [
      { id: 'a', tipo: 'opcion', opciones: ['Uno'], otro: true, texto: 'A' },
      { id: 'b', tipo: 'corto', texto: 'B', obligatoria: true },
      { id: 'c', tipo: 'parrafo', texto: 'C' },
    ],
  }],
}

describe('validarFormulario', () => {
  it('pide identificación, obligatorias y el texto de Otro', () => {
    const e = validarFormulario(def, { nombre: '', fechaRespuesta: '' }, { a: 'Otro' })
    expect(Object.keys(e).sort()).toEqual(['a', 'b', 'fechaRespuesta', 'nombre'])
  })
  it('acepta un formulario completo', () => {
    const e = validarFormulario(def, { nombre: 'Equipo', fechaRespuesta: '2026-12-30' }, { a: 'Otro', a__otro: 'algo', b: 'x' })
    expect(e).toEqual({})
  })
})

describe('respuestasParaEnviar', () => {
  it('resuelve Otro y descarta vacíos y claves ajenas', () => {
    expect(respuestasParaEnviar(def, { a: 'Otro', a__otro: ' algo ', b: 'x', c: '  ', z: 'no' }))
      .toEqual({ a: 'Otro: algo', b: 'x' })
  })
})

describe('definición de Supervisión de Concursos', () => {
  it('no repite ids de pregunta', () => {
    const ids = supervisionConcursos2026.secciones.flatMap((s) => s.preguntas.map((p) => p.id))
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.length).toBe(25)
  })
})
