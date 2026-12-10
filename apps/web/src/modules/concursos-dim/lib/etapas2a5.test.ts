import { describe, it, expect } from 'vitest'
import type { Usuario } from '@srrhh/types'
import {
  calcularOrdenMerito, candidatosPropuestos, etapa4Habilitada, etapa5Habilitada, conSaltoOm, etapa2Completa, etapa3Habilitada, etapaBloqueada, faltantesOrdenMerito, etiquetaOm, juradosCompatibles, motivoSoloLecturaEtapa,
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
describe('etapa 3: orden de mérito', () => {
  const ins = (id: string, apellido: string, nota: number | null, presentoExamen = true) => ({ id, apellido, nombre: 'X', nota, presentoExamen, ordenMerito: null })
  it('ordena por nota descendente y desempata por apellido', () => {
    const r = calcularOrdenMerito([ins('a', 'Zapata', 8), ins('b', 'Alvarez', 8), ins('c', 'Mora', 9.5), ins('d', 'Lopez', 4)])
    expect([r.get('c'), r.get('b'), r.get('a'), r.get('d')]).toEqual([1, 2, 3, 4])
  })
  it('no rankea a los ausentes ni a los presentados sin nota', () => {
    const r = calcularOrdenMerito([ins('a', 'A', 7), ins('b', 'B', 9, false), ins('c', 'C', null)])
    expect(r.get('a')).toBe(1)
    expect(r.get('b')).toBeNull()
    expect(r.get('c')).toBeNull()
  })
  it('faltantesOrdenMerito detecta repetidas y presentados sin posición', () => {
    expect(faltantesOrdenMerito([{ presentoExamen: true, ordenMerito: 1 }, { presentoExamen: true, ordenMerito: 1 }, { presentoExamen: true, ordenMerito: null }]))
      .toEqual({ hayRepetidas: true, presentadosSinPos: 1 })
    expect(faltantesOrdenMerito([{ presentoExamen: true, ordenMerito: 1 }, { presentoExamen: false, ordenMerito: null }]))
      .toEqual({ hayRepetidas: false, presentadosSinPos: 0 })
  })
  it('etapa3Habilitada: etapa 2 completa o salto por OM', () => {
    const completa = { fechaAutorizacion: '2026-01-01', disposicion: 'D', tipoGestion: 'centralizado' }
    expect(etapa3Habilitada(completa, true)).toBe(true)
    expect(etapa3Habilitada(completa, false)).toBe(false)
    expect(etapa3Habilitada({ saltoOmAt: '2026-02-01' }, false)).toBe(true)
    expect(etapa3Habilitada(null, false)).toBe(false)
  })
})

describe('candidatosPropuestos / etapa4Habilitada', () => {
  const ins = (id: string, ordenMerito: number | null, presentoExamen = true) => ({ id, presentoExamen, ordenMerito })
  it('ordena por posición y excluye rechazados, no presentados y sin posición', () => {
    const r = candidatosPropuestos([ins('c', 3), ins('a', 1), ins('b', 2), ins('d', null), ins('e', 4, false)], ['b'])
    expect(r.map((i) => i.id)).toEqual(['a', 'c'])
  })
  it('sin rechazados definidos no filtra', () => {
    expect(candidatosPropuestos([ins('a', 1)], undefined)).toHaveLength(1)
  })
  it('se habilita con OM confirmado, con posiciones o con salto', () => {
    expect(etapa4Habilitada({ ordenMeritoConfirmado: true }, [])).toBe(true)
    expect(etapa4Habilitada({}, [ins('a', 1)])).toBe(true)
    expect(etapa4Habilitada({ saltoOmAt: '2026-01-01' }, [])).toBe(true)
    expect(etapa4Habilitada({}, [ins('a', null)])).toBe(false)
  })
})
describe('etapa 5', () => {
  it('se habilita solo con la fecha de IFACS', () => {
    expect(etapa5Habilitada({ fechaIfacs: '2026-03-01' })).toBe(true)
    expect(etapa5Habilitada({})).toBe(false)
    expect(etapa5Habilitada(null)).toBe(false)
  })
  it('un concurso finalizado sigue editable en la etapa 5 (falta el alta SIAL) y bloqueado en las demás', () => {
    const u = usuario('editar', 'tab:designacion', 'tab:ifacs-insal')
    expect(motivoSoloLecturaEtapa(u, concurso({ estado: 'finalizado' }), 5)).toBeNull()
    expect(motivoSoloLecturaEtapa(u, concurso({ estado: 'finalizado' }), 4)).toMatch(/finalizado/)
    expect(motivoSoloLecturaEtapa(u, concurso({ estado: 'suspendido' }), 5)).toMatch(/suspendido/)
    expect(motivoSoloLecturaEtapa(usuario('editar'), concurso(), 5)).toMatch(/permiso/)
  })
})
