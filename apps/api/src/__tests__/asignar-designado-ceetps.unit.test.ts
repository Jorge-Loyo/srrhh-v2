import { describe, expect, it } from 'vitest'
import { asignarDesignadoCeetpsSchema } from '../modules/concursos-ceetps/concursos-ceetps.schema.js'

describe('asignarDesignadoCeetpsSchema', () => {
  it('acepta una referencia y normaliza el CUIL a dígitos', () => {
    const r = asignarDesignadoCeetpsSchema.parse({ refCuil: '20-40677526-8', refNombre: ' Marquez, Christian ' })
    expect(r).toEqual({ refCuil: '20406775268', refNombre: 'Marquez, Christian' })
  })
  it('acepta una persona existente por su CUIL (D3: dim_personas) y lo normaliza a dígitos', () => {
    expect(asignarDesignadoCeetpsSchema.parse({ personaId: '27-11111111-2' })).toEqual({ personaId: '27111111112' })
  })
  it('rechaza el id viejo de la tabla personas (uuid)', () => {
    expect(() => asignarDesignadoCeetpsSchema.parse({ personaId: '11111111-1111-4111-8111-111111111111' })).toThrow()
  })
  it('rechaza CUIL de largo incorrecto o sin nombre', () => {
    expect(() => asignarDesignadoCeetpsSchema.parse({ refCuil: '123', refNombre: 'X' })).toThrow()
    expect(() => asignarDesignadoCeetpsSchema.parse({ refCuil: '20406775268', refNombre: ' ' })).toThrow()
  })
})
