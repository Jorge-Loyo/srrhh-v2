import { describe, expect, it } from 'vitest'
import type { DimConcursoCeetps } from '@prisma/client'
import { armarArchivoRonda, limpiezaRonda } from '../modules/concursos-ceetps/desierto.ronda.js'

const f = (s: string) => new Date(s)
const h = {
  concursoId: 'c1',
  dispoLlamado: 'DISPO 55/2026',
  fechaInscDesde: f('2026-10-01'), fechaInscHasta: f('2026-10-10'),
  fechaExamen: f('2026-10-20'), fechaOrdenMerito: f('2026-10-25'),
  expedienteDesignacion: 'EX-2026-777', cargaDocumentacion: true, fechaAptoMedico: f('2026-11-05'),
  proyectoResolucion: true, resoALaFirma: false, resolucionDesignacion: 'R'.repeat(300), fechaResolucion: f('2026-11-20'),
  codigoSial: 'S'.repeat(80), dispoDesignacion: 'DD-1', juradoCantTitulares: 3, puntajeMinimoExamen: 7,
  fechaIfacs: f('2026-10-30'), fechaInsal: f('2026-11-02'), insalRechazados: ['i9'],
  // etapa 1 / autorización: no se tocan
  fechaBaja: f('2026-05-01'), expedienteConcurso: 'EX-2026-1', ifAutorizacion: 'IF-1', fechaAutorizacion: f('2026-06-01'),
  tipoGestion: 'ATP', puestoSolicitado: 'Enfermero', cambioEspecialidad: true,
} as unknown as DimConcursoCeetps

const body = { dispoDesierta: 'DISPO 99/2026', fechaDispoDesierta: '2026-12-01', observaciones: 'sin postulantes aptos' }

describe('armarArchivoRonda', () => {
  const insc = [{ id: 'i1', apellido: 'A' }, { id: 'i2', apellido: 'B' }]
  const jur = [{ id: 'm1', rol: 'titular' }]

  it('copia en columnas tipadas lo que CPH copia y cuenta los inscriptos', () => {
    const r = armarArchivoRonda(h, insc, jur, body, 2, 'u1')
    expect(r).toMatchObject({
      concursoId: 'c1', nroRonda: 2, dispoDesierta: 'DISPO 99/2026', observaciones: 'sin postulantes aptos',
      disposicion: 'DISPO 55/2026', qInscriptos: 2, eeDesignacion: 'EX-2026-777', cargaDocumentacion: true,
      proyectoResolucion: true, resoALaFirma: false, registradoPorId: 'u1',
    })
    expect(r.fechaDispoDesierta).toEqual(new Date('2026-12-01'))
    expect(r.fechaInscDesde).toEqual(f('2026-10-01'))
    expect(r.cargoSial).toBe('S'.repeat(80))
  })

  it('no recorta textos largos (la tabla se ensanchó a 500 y 100)', () => {
    const r = armarArchivoRonda(h, [], [], body, 1, 'u1')
    expect(r.resolucionDesignacion).toBe('R'.repeat(300))
  })

  it('guarda en datos jurado e inscriptos completos y lo propio de CEETPS', () => {
    const r = armarArchivoRonda(h, insc, jur, body, 1, 'u1')
    const d = r.datos as Record<string, unknown>
    expect(d.inscriptos).toEqual(insc)
    expect(d.jurado).toEqual(jur)
    expect(d.dispoDesignacion).toBe('DD-1')
    expect(d.juradoCantTitulares).toBe(3)
    expect(d.puntajeMinimoExamen).toBe(7)
  })

  it('con 0 inscriptos y 0 jurado archiva arreglos vacíos', () => {
    const r = armarArchivoRonda(h, [], [], body, 1, 'u1')
    expect(r.qInscriptos).toBe(0)
    expect((r.datos as Record<string, unknown>).inscriptos).toEqual([])
    expect((r.datos as Record<string, unknown>).jurado).toEqual([])
  })

  it('sin observaciones guarda null', () => {
    const r = armarArchivoRonda(h, [], [], { dispoDesierta: 'D', fechaDispoDesierta: '2026-12-01' }, 1, 'u1')
    expect(r.observaciones).toBeNull()
  })
})

describe('limpiezaRonda', () => {
  const l = limpiezaRonda(body) as Record<string, unknown>

  it('fija la disposición de desierto y el sub-estado k-desierto', () => {
    expect(l.dispoDesierta).toBe('DISPO 99/2026')
    expect(l.fechaDispoDesierta).toEqual(new Date('2026-12-01'))
    expect(l.subEstado).toBe('k-desierto')
  })

  it('deja la ronda nueva limpia (etapas 2 a 5)', () => {
    for (const k of ['dispoLlamado', 'fechaInscDesde', 'fechaExamen', 'fechaOrdenMerito', 'fechaIfacs', 'fechaInsal',
      'inscriptoReservadoId', 'insalAceptado', 'expedienteDesignacion', 'resolucionDesignacion', 'personaDesignadaId',
      'designadoRefCuil', 'codigoSial', 'puntajeMinimoExamen', 'juradoCantTitulares']) {
      expect(l[k], k).toBeNull()
    }
    expect(l.inscripcionCerrada).toBe(false)
    expect(l.ordenMeritoConfirmado).toBe(false)
    expect(l.insalRechazados).toEqual([])
    expect(l.cronograma).toEqual({})
  })

  it('no toca la etapa 1 ni la autorización', () => {
    for (const k of ['fechaBaja', 'expedienteConcurso', 'ifAutorizacion', 'fechaAutorizacion', 'tipoGestion',
      'puestoSolicitado', 'cambioEspecialidad', 'especialidadSolicitada', 'pendienteAutorizacion', 'cantidadCargos']) {
      expect(k in l, k).toBe(false)
    }
  })
})
