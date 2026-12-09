import { describe, expect, it, vi } from 'vitest'
import { recalcularSubEstadoCeetpsTx } from '../modules/actualizadores/concursos/subEstadoCeetps.js'

const hija = (over: Record<string, unknown> = {}) => ({
  concursoId: 'c1', subEstado: null, expedienteConcurso: null, ifAutorizacion: null, fechaAutorizacion: null, fechaBaja: null,
  dispoLlamado: null, fechaInscDesde: null, fechaInscHasta: null, inscripcionCerrada: false, ordenMeritoConfirmado: false,
  fechaExamen: null, fechaOrdenMerito: null, fechaIfacs: null, fechaInsal: null, expedienteDesignacion: null,
  dispoDesignacion: null, resolucionDesignacion: null, altaSial: null, dispoDesierta: null, fechaDispoDesierta: null,
  concurso: { estado: 'activo', eeBaja: 'EX-BAJA', eeConcurso: 'EX-CONC' },
  ...over,
})

describe('recalcularSubEstadoCeetpsTx', () => {
  it('calcula el sub-estado con los datos cargados y solo escribe si cambia', async () => {
    const tx = {
      dimConcursoCeetps: {
        findMany: vi.fn().mockResolvedValue([
          hija(),                                                   // con expediente: a-caratulado
          hija({ concursoId: 'c2', subEstado: '6 - tad', fechaIfacs: new Date('2026-10-01') }), // IFACS cargado
          hija({ concursoId: 'c3', subEstado: 'a-caratulado' }),    // ya está bien
        ]),
        update: vi.fn().mockResolvedValue({}),
      },
    }
    const n = await recalcularSubEstadoCeetpsTx(tx, ['c1', 'c2', 'c3'])
    expect(n).toBe(2)
    expect(tx.dimConcursoCeetps.update).toHaveBeenCalledWith({ where: { concursoId: 'c1' }, data: { subEstado: 'a-caratulado' } })
    expect(tx.dimConcursoCeetps.update).toHaveBeenCalledWith({ where: { concursoId: 'c2' }, data: { subEstado: 'e-ifacs' } })
  })
  it('sin concursos no consulta nada', async () => {
    const tx = { dimConcursoCeetps: { findMany: vi.fn(), update: vi.fn() } }
    expect(await recalcularSubEstadoCeetpsTx(tx, [])).toBe(0)
    expect(tx.dimConcursoCeetps.findMany).not.toHaveBeenCalled()
  })
})
