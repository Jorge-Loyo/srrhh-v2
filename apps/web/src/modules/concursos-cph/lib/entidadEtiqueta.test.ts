import { describe, it, expect } from 'vitest'
import { entidadEtiqueta } from './entidadEtiqueta'

describe('entidadEtiqueta', () => {
  it('las listas sobre dim_* etiquetan dim_concurso, sea CPH o CEETPS', () => {
    expect(entidadEtiqueta(true, false)).toBe('dim_concurso')
    expect(entidadEtiqueta(true, true)).toBe('dim_concurso')
  })
  it('las listas viejas conservan su entidad', () => {
    expect(entidadEtiqueta(false, false)).toBe('concurso_cph')
    expect(entidadEtiqueta(false, true)).toBe('concurso_ceetps')
  })
})
