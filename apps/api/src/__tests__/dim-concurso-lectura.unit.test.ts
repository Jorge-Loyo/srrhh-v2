import { describe, it, expect, vi } from 'vitest'
import { cargarConcursoLectura } from '../modules/dim-concursos-comun/concursoLectura.js'

// El detalle del concurso pide las relaciones en paralelo (con include, Prisma las pedía de a una: ~350 ms cada una
// contra Neon). Tiene que devolver la misma forma que el include.
const CONCURSO = { id: 'c1', tipo: 'ceetps', efector: 'HGAP', tipoCargoid: 7, especialidadId: 9 }
function db(concurso: unknown = CONCURSO) {
  return {
    dimConcurso: { findUnique: vi.fn(async () => concurso) },
    dimConcursoCph: { findUnique: vi.fn(async () => null) },
    dimConcursoCeetps: { findUnique: vi.fn(async () => ({ id: 'h1', concursoId: 'c1' })) },
    dimEfectores: { findUnique: vi.fn(async () => ({ sigla: 'HGAP', nombre: 'Hospital Penna' })) },
    dimTiposCargos: { findUnique: vi.fn(async () => ({ id: 7, nombre: 'Enfermero', codigoRegistro: '87' })) },
    dimEspecialidades: { findUnique: vi.fn(async () => ({ id: 9, nombre: 'Enfermería', tipoCargoid: 7 })) },
  }
}

describe('cargarConcursoLectura', () => {
  it('arma el concurso con sus relaciones, sin include', async () => {
    const d = db()
    const c = await cargarConcursoLectura(d as never, 'ceetps', 'c1')
    expect(c).toEqual({
      ...CONCURSO,
      efectorRel: { sigla: 'HGAP', nombre: 'Hospital Penna' },
      tipoCargo: { id: 7, nombre: 'Enfermero', codigoRegistro: '87' },
      especialidad: { id: 9, nombre: 'Enfermería', tipoCargoid: 7 },
      cph: null,
      ceetps: { id: 'h1', concursoId: 'c1' },
    })
    expect(d.dimConcurso.findUnique).toHaveBeenCalledWith({ where: { id: 'c1' } })
  })

  it('sin puesto ni especialidad no los busca', async () => {
    const d = db({ ...CONCURSO, tipoCargoid: null, especialidadId: null })
    const c = await cargarConcursoLectura(d as never, 'ceetps', 'c1')
    expect(c.tipoCargo).toBeNull()
    expect(c.especialidad).toBeNull()
    expect(d.dimTiposCargos.findUnique).not.toHaveBeenCalled()
  })

  it('404 si no existe o es de otro tipo', async () => {
    await expect(cargarConcursoLectura(db(null) as never, 'ceetps', 'c1')).rejects.toThrow(/no encontrado/)
    await expect(cargarConcursoLectura(db() as never, 'cph', 'c1')).rejects.toThrow(/no encontrado/)
  })
})
