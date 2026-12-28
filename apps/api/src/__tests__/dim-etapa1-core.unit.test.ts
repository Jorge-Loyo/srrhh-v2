import { describe, it, expect } from 'vitest'
import {
  evaluarEtapa1, normalizarSigla, bloqueosEtapa1, estaEnEtapa1,
  type ContextoEvaluacion, type PropuestaEtapa1,
} from '../modules/dim-concursos-comun/etapa1.core.js'
import { prefijosPermitidos, prefijoDeCodigo, prefijoDestino } from '../shared/transformacionCargo.pure.js'

const actual = { eeConcurso: 'EX-1', ifAutorizacion: null, efector: 'HGAIP', codigoRegistro: '87', tipoCargoId: 10, especialidadId: null }
function ctx(over: Partial<ContextoEvaluacion> = {}): ContextoEvaluacion {
  return {
    actual, literalPuestoPropuesto: 'Enfermero', cargo: { codigoCargo: 'ENF-00100' },
    efectorActualCanonico: 'HGAIP', efectorPropuestoCanonico: 'HGAIP',
    aprobadas: 0, pendientes: 0, enEtapa1: true, ...over,
  }
}
const prop = (o: Partial<PropuestaEtapa1> = {}): PropuestaEtapa1 => ({ eeConcurso: 'EX-1', ...o })

describe('evaluarEtapa1: a quién se pide autorización', () => {
  it('primera carga del expediente: SGRASV, sin Director', () => {
    const r = evaluarEtapa1(prop(), ctx({ actual: { ...actual, eeConcurso: null } }))
    expect(r.autorizacion).toBe('ninguna')
    expect(r.requiereDirector).toBe(false)
    expect(r.hayCambiosAutorizables).toBe(false)
  })
  it('sin cambios y cadena completa: ninguna', () => {
    expect(evaluarEtapa1(prop(), ctx({ aprobadas: 1 })).autorizacion).toBe('ninguna')
  })
  it('sin cambios, con expediente y sin cadena (260 CPH a-caratulado): solicita SGRASV', () => {
    expect(evaluarEtapa1(prop(), ctx()).autorizacion).toBe('ninguna')
  })
  it('sin cambios y fuera de la etapa 1: ninguna', () => {
    expect(evaluarEtapa1(prop(), ctx({ enEtapa1: false })).autorizacion).toBe('ninguna')
  })
  it('modificar el expediente ya cargado: SGRASV', () => {
    const r = evaluarEtapa1(prop({ eeConcurso: 'EX-2' }), ctx({ aprobadas: 1 }))
    expect(r.autorizacion).toBe('ninguna')
    expect(r.cambios.map((c) => c.campo)).toContain('eeConcurso')
  })
  it('cambio de efector: SGRASV y Director, y transforma el cargo', () => {
    const r = evaluarEtapa1(prop({ efector: 'HGNPM' }), ctx({ efectorPropuestoCanonico: 'HGNPM' }))
    expect(r.autorizacion).toBe('ninguna')
    expect(r.requiereDirector).toBe(true)
    expect(r.transformacion?.cargoOrigen).toBe('ENF-00100')
  })
  it('cambio de carrera: SGRASV y Director, y transforma el cargo', () => {
    const r = evaluarEtapa1(prop({ codigoRegistro: '85' }), ctx({ literalPuestoPropuesto: 'Auxiliar de Enfermería' }))
    expect(r.autorizacion).toBe('ninguna')
    expect(r.transformacion?.prefijoNuevo).toBe('ENF')
  })
  it('cambio de puesto con prefijo válido: SGRASV, sin transformar', () => {
    const r = evaluarEtapa1(prop({ tipoCargoId: 11 }), ctx({ aprobadas: 1 }))
    expect(r.autorizacion).toBe('ninguna')
    expect(r.transformacion).toBeNull()
  })
  it('ENF- pasa a ENF-ATP- por pedido explícito', () => {
    const r = evaluarEtapa1(prop({ transformar: { prefijo: 'ENF-ATP' } }), ctx({ aprobadas: 1 }))
    expect(r.transformacion).toEqual({ cargoOrigen: 'ENF-00100', prefijoOrigen: 'ENF', prefijoNuevo: 'ENF-ATP' })
    expect(r.autorizacion).toBe('ninguna')
  })
  it('puesto que ya no es del prefijo del cargo (CPH -> otro acrónimo): transforma', () => {
    const r = evaluarEtapa1(prop({ tipoCargoId: 99 }), ctx({ cargo: { codigoCargo: 'ENF-00100' }, literalPuestoPropuesto: 'Técnico' , actual: { ...actual, codigoRegistro: '85' } }))
    expect(r.transformacion?.prefijoNuevo).toBe('TEC')
  })
  it('sin cargo en dim_cargos no hay transformación', () => {
    const r = evaluarEtapa1(prop({ efector: 'HGNPM' }), ctx({ cargo: null, efectorPropuestoCanonico: 'HGNPM' }))
    expect(r.transformacion).toBeNull()
    expect(r.autorizacion).toBe('ninguna')
  })
})

describe('normalizarSigla', () => {
  it('mayúsculas, espacios y caracteres invisibles no cuentan como cambio', () => {
    expect(normalizarSigla(' hg\u200bAIP ')).toBe('HGAIP')
    const r = evaluarEtapa1(prop(), ctx({ efectorActualCanonico: 'HGAIP', efectorPropuestoCanonico: normalizarSigla(' hgaip\u00a0') , aprobadas: 1 }))
    expect(r.cambios.find((c) => c.campo === 'efector')).toBeUndefined()
  })
})

describe('prefijos', () => {
  it('prefijoDeCodigo', () => {
    expect(prefijoDeCodigo('ENF-ATP-00012')).toBe('ENF-ATP')
    expect(prefijoDeCodigo('R-CPH-G-000123')).toBe('R-CPH-G')
  })
  it('ENF-ATP solo para la carrera 87 con puesto de enfermería', () => {
    expect(prefijosPermitidos({ cr: '87', literalPuesto: 'Enfermero' })).toContain('ENF-ATP')
    expect(prefijosPermitidos({ cr: '85', literalPuesto: 'Auxiliar de Enfermería' })).not.toContain('ENF-ATP')
    expect(prefijosPermitidos({ cr: '87', literalPuesto: 'Administrativo' })).not.toContain('ENF-ATP')
  })
  it('CPH admite CPH-P y CPH-G', () => {
    expect(prefijosPermitidos({ cr: '37', literalPuesto: 'Médico' }).sort()).toEqual(['CPH-G', 'CPH-P'])
  })
  it('prefijoDestino conserva el de origen si es válido y rechaza uno no permitido', () => {
    expect(prefijoDestino({ cr: '37', literalPuesto: 'Médico', prefijoOrigen: 'CPH-G' })).toBe('CPH-G')
    expect(prefijoDestino({ cr: '87', literalPuesto: 'Enfermero', prefijoOrigen: 'ENF', prefijoElegido: 'TEC' })).toBeNull()
  })
})

describe('bloqueosEtapa1 y etapa', () => {
  const base = {
    estado: 'activo', subEstado: 'a-caratulado', codigoCargo: 'ENF-00100',
    cargoEnDim: { codigoCargo: 'ENF-00100', estado: 'Vigente' }, otroConcursoAbiertoId: null,
    hayTransformacion: false, cambiaCarrera: false, tieneDatosDeEtapas: false, cargoOcupado: false, suspendidoOFinalizado: false,
  }
  it('sin problemas no bloquea', () => expect(bloqueosEtapa1(base)).toEqual([]))
  it('las jefaturas ENF-J/TEC-J/SGAII-J/EG-J no se concursan; un EG de ejecución sí', () => {
    expect(bloqueosEtapa1({ ...base, codigoCargo: 'EG-00005' }).map((b) => b.codigo)).not.toContain('no_concursable')
    for (const c of ['ENF-J-00001', 'TEC-J-00002', 'SGAII-J-00003', 'EG-J-00004']) {
      expect(bloqueosEtapa1({ ...base, codigoCargo: c }).map((b) => b.codigo)).toContain('no_concursable')
    }
  })
  it('no permite un segundo concurso abierto en el cargo', () => {
    const b = bloqueosEtapa1({ ...base, otroConcursoAbiertoId: 'otro-id' })
    expect(b[0]!.codigo).toBe('otro_concurso_abierto')
    expect(b[0]!.mensaje).toContain('otro-id')
  })
  it('cargo No vigente, cerrado, ocupado y carrera con datos', () => {
    expect(bloqueosEtapa1({ ...base, cargoEnDim: { codigoCargo: 'ENF-00100', estado: 'No vigente' } }).map((b) => b.codigo)).toEqual(['cargo_no_vigente'])
    expect(bloqueosEtapa1({ ...base, suspendidoOFinalizado: true }).map((b) => b.codigo)).toEqual(['cerrado'])
    expect(bloqueosEtapa1({ ...base, hayTransformacion: true, cargoOcupado: true }).map((b) => b.codigo)).toEqual(['cargo_ocupado'])
    expect(bloqueosEtapa1({ ...base, cambiaCarrera: true, tieneDatosDeEtapas: true }).map((b) => b.codigo)).toEqual(['carrera_con_datos'])
  })
  it('q-desierto (CPH) y k-desierto (CEETPS) vuelven a la etapa 1', () => {
    expect(estaEnEtapa1('cph', 'q-desierto', 1)).toBe(true)
    expect(estaEnEtapa1('ceetps', 'k-desierto', 1)).toBe(true)
    expect(estaEnEtapa1('cph', 'b-sorteo jur', 2)).toBe(false)
    expect(estaEnEtapa1('cph', 'a-caratulado', 2)).toBe(false)
    expect(estaEnEtapa1('ceetps', '3 - dispo llamado', null)).toBe(false)
  })
})
