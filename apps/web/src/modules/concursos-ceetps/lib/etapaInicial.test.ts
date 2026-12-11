import { describe, expect, it } from 'vitest'
import { etapaInicialPorDatos } from './etapaInicial'

describe('etapaInicialPorDatos', () => {
  it('sin datos de las etapas 3 a 5 no elige nada (abre en la etapa 2)', () => {
    expect(etapaInicialPorDatos(undefined)).toBeNull()
    expect(etapaInicialPorDatos({})).toBeNull()
    expect(etapaInicialPorDatos({ cronograma: {}, estadoApto: null, cargaDocumentacion: false, fechaIfacs: '' })).toBeNull()
    expect(etapaInicialPorDatos({ cronograma: { examen: null, inscripcion_desde: null } })).toBeNull()
  })

  it('con fechas en el cronograma abre en la etapa 3', () => {
    expect(etapaInicialPorDatos({ cronograma: { inscripcion_desde: '2026-12-01', examen: null } })).toBe('inscripcion')
  })

  it('con IFACS, INSAL o un candidato reservado abre en la etapa 4', () => {
    expect(etapaInicialPorDatos({ fechaIfacs: '2026-09-25' })).toBe('ifacs_insal')
    expect(etapaInicialPorDatos({ fechaInsal: '2026-09-30' })).toBe('ifacs_insal')
    expect(etapaInicialPorDatos({ inscriptoReservadoId: 'i1' })).toBe('ifacs_insal')
  })

  it('con cualquier dato de la designación abre en la etapa 5', () => {
    expect(etapaInicialPorDatos({ expedienteDesignacion: 'EX-1' })).toBe('designacion')
    expect(etapaInicialPorDatos({ designadoRefCuil: '20391539996' })).toBe('designacion')
    expect(etapaInicialPorDatos({ cargaDocumentacion: true })).toBe('designacion')
    expect(etapaInicialPorDatos({ estadoApto: 'APTO' })).toBe('designacion')
  })

  it('gana la etapa más avanzada', () => {
    expect(
      etapaInicialPorDatos({ cronograma: { examen: '2026-12-20' }, fechaIfacs: '2026-09-25', dispoDesignacion: 'DI-1' }),
    ).toBe('designacion')
    expect(etapaInicialPorDatos({ cronograma: { examen: '2026-12-20' }, fechaIfacs: '2026-09-25' })).toBe('ifacs_insal')
  })
})
