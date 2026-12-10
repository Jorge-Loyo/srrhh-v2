import { describe, it, expect } from 'vitest'
import { avanceGrupo, rutaCaratular, textoAvance, textoSinConcurso } from './nuevosCargos'

describe('rutaCaratular', () => {
  it('CPH abre el wizard del concurso (id de ConcursoCph), nunca la ruta muerta nuevo/wizard', () => {
    const ruta = rutaCaratular({ tipo: 'cph', detalleId: 'abc-123' })
    expect(ruta).toBe('/concursos/cph/abc-123/wizard')
    expect(ruta).not.toContain('nuevo')
  })

  it('CEETPS abre el wizard dim del concurso', () => {
    expect(rutaCaratular({ tipo: 'ceetps', detalleId: 'xyz' })).toBe('/concursos/ceetps/xyz/wizard')
  })
})

describe('textoAvance y avanceGrupo', () => {
  it('describe en qué etapa está cada concurso y cuántos del grupo ya pasaron la etapa 1', () => {
    expect(textoAvance({ estado: 'no_iniciado', etapa: 1, eeConcurso: null })).toBe('Sin iniciar')
    expect(textoAvance({ estado: 'activo', etapa: 1, eeConcurso: 'EX-1' })).toBe('Etapa 1 · caratulado')
    expect(textoAvance({ estado: 'activo', etapa: 3, eeConcurso: 'EX-1' })).toBe('Etapa 3 · Inscripción y examen')
    expect(textoAvance({ estado: 'finalizado', etapa: 5, eeConcurso: 'EX-1' })).toBe('Finalizado')
    expect(avanceGrupo([{ etapa: 1, estado: 'no_iniciado' }, { etapa: 2, estado: 'activo' }, { etapa: 5, estado: 'finalizado' }])).toEqual({ enCurso: 2, total: 3 })
  })
})

describe('textoSinConcurso', () => {
  it('distingue cargos sin tipo de los anteriores al paso 3', () => {
    expect(textoSinConcurso('sin_tipo')).toBe('Sin tipo de concurso definido')
    expect(textoSinConcurso('sin_concurso')).toContain('anterior')
  })
})
