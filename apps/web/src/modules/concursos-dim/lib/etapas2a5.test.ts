import { describe, it, expect } from 'vitest'
import type { Usuario } from '@srrhh/types'
import {
  conSaltoOm, etapa2Completa, etapaBloqueada, etiquetaOm, juradosCompatibles, motivoSoloLecturaEtapa,
  puedeEditarEtapa, puedeOperarOm, textoNoHabilitado, type JuradoVigenteDim, type OmDisponible,
} from './etapas2a5'
import type { ConcursoDimDetalle } from './etapa1'

const usuario = (...acciones: string[]) => ({ permisos: acciones.map((accion) => ({ modulo: 'concursos-cph', accion })) }) as unknown as Usuario
function concurso(over: Record<string, unknown> = {}): ConcursoDimDetalle {
  return { id: 'c1', tipo: 'cph', estado: 'activo', motivoOrigen: 'alta_por_baja', eeCreacion: null, cph: { suspendido: false }, ...over } as unknown as ConcursoDimDetalle
}

describe('puedeEditarEtapa', () => {
  it('exige concursos-cph/editar y la pestaña de la etapa', () => {
    expect(puedeEditarEtapa(usuario('editar', 'tab:autorizacion-jurado'), 2)).toBe(true)
    expect(puedeEditarEtapa(usuario('editar'), 2)).toBe(false)
    expect(puedeEditarEtapa(usuario('tab:autorizacion-jurado'), 2)).toBe(false)
    expect(puedeEditarEtapa(null, 2)).toBe(false)
  })
  it('cada etapa usa su propia pestaña', () => {
    const u = usuario('editar', 'tab:inscripcion-examen-om', 'tab:ifacs-insal', 'tab:designacion')
    expect(puedeEditarEtapa(u, 2)).toBe(false)
    expect(puedeEditarEtapa(u, 3)).toBe(true)
    expect(puedeEditarEtapa(u, 4)).toBe(true)
    expect(puedeEditarEtapa(u, 5)).toBe(true)
  })
  it('el salto por OM solo pide la pestaña de la etapa 2', () => {
    expect(puedeOperarOm(usuario('tab:autorizacion-jurado'))).toBe(true)
    expect(puedeOperarOm(usuario('editar'))).toBe(false)
  })
})

describe('etapaBloqueada / motivoSoloLecturaEtapa', () => {
  const u = usuario('editar', 'tab:autorizacion-jurado')
  it('concurso activo y autorizado: editable', () => {
    expect(etapaBloqueada(concurso())).toBeNull()
    expect(motivoSoloLecturaEtapa(u, concurso(), 2)).toBeNull()
  })
  it('finalizado, suspendido, hermano y nuevo cargo sin autorizar bloquean', () => {
    expect(etapaBloqueada(concurso({ estado: 'finalizado' }))).toMatch(/finalizado/)
    expect(etapaBloqueada(concurso({ estado: 'suspendido' }))).toMatch(/suspendido/)
    expect(etapaBloqueada(concurso({ cph: { suspendido: true } }))).toMatch(/suspendido/)
    expect(etapaBloqueada(concurso({ division: { esHermano: true, principal: { id: 'p', codigoCargo: 'ENF-1', eeConcurso: null }, hermanos: [] } }))).toMatch(/principal ENF-1/)
    expect(etapaBloqueada(concurso({ motivoOrigen: 'nuevo_cargo' }))).toMatch(/SGRASV/)
    expect(etapaBloqueada(concurso({ motivoOrigen: 'nuevo_cargo', eeCreacion: 'EX-1' }))).toBeNull()
  })
  it('sin permiso se informa antes que el estado del concurso', () => {
    expect(motivoSoloLecturaEtapa(usuario('editar'), concurso({ estado: 'finalizado' }), 2)).toMatch(/permiso/)
  })
})

describe('etapa2Completa', () => {
  const cph = { fechaAutorizacion: '2026-05-01', disposicion: 'DI-1', tipoGestion: 'centralizado' }
  it('pide fecha, jurado confirmado, disposición y tipo de gestión', () => {
    expect(etapa2Completa(cph, true)).toBe(true)
    expect(etapa2Completa(cph, false)).toBe(false)
    expect(etapa2Completa({ ...cph, disposicion: null }, true)).toBe(false)
    expect(etapa2Completa({ ...cph, tipoGestion: null }, true)).toBe(false)
    expect(etapa2Completa({ ...cph, fechaAutorizacion: null }, true)).toBe(false)
    expect(etapa2Completa(null, true)).toBe(false)
  })
  it('conSaltoOm', () => {
    expect(conSaltoOm({ saltoOmAt: '2026-05-01T00:00:00Z' })).toBe(true)
    expect(conSaltoOm({ saltoOmAt: null })).toBe(false)
  })
})

describe('juradosCompatibles', () => {
  const j = (over: Partial<JuradoVigenteDim> & { efector?: string; esp?: string }): JuradoVigenteDim => ({
    id: 'j1', concursoId: 'otro', vigente: true, confirmado: true, fechaSorteo: '2026-05-01', fechaVencimiento: '2026-11-01',
    ambito: 'hospital', observaciones: null, miembros: [], criterios: { especialidadConcurso: over.esp ?? 'Clínica Médica' },
    concurso: { concursoId: 'otro', especialidadSolicitada: null, concurso: { codigoCargo: 'X', efector: over.efector ?? 'HGAIP', especialidad: null } },
    ...over,
  }) as JuradoVigenteDim
  const base = { concursoId: 'c1', tipoGestion: 'descentralizado', especialidad: 'Clinica Medica', efector: 'HGAIP' }
  it('misma especialidad (sin tildes) y mismo efector', () => {
    expect(juradosCompatibles([j({})], base)).toHaveLength(1)
    expect(juradosCompatibles([j({ efector: 'HGNPM' })], base)).toHaveLength(0)
    expect(juradosCompatibles([j({ esp: 'Pediatría' })], base)).toHaveLength(0)
  })
  it('centralizado no mira el efector; sin tipo de gestión no sugiere nada', () => {
    expect(juradosCompatibles([j({ efector: 'HGNPM' })], { ...base, tipoGestion: 'centralizado' })).toHaveLength(1)
    expect(juradosCompatibles([j({})], { ...base, tipoGestion: null })).toHaveLength(0)
  })
  it('descarta vencidos y los del propio concurso', () => {
    expect(juradosCompatibles([j({ vigente: false })], base)).toHaveLength(0)
    expect(juradosCompatibles([j({ concursoId: 'c1' })], base)).toHaveLength(0)
  })
})

describe('textos de OM', () => {
  it('textoNoHabilitado y etiquetaOm', () => {
    expect(textoNoHabilitado('sin_tipo_gestion')).toMatch(/tipo de gestión/)
    expect(textoNoHabilitado(null)).toMatch(/No se pueden/)
    const o = { concursoOrigen: { codigo: 'MED-1' }, especialidad: 'Cardio', puesto: null, vigenteHasta: '2026-12-31T00:00:00Z' } as unknown as OmDisponible
    expect(etiquetaOm(o)).toBe('MED-1 · Cardio · vigente hasta 31/12/2026')
  })
})
