import { describe, it, expect } from 'vitest'
import { resolverCargoBaja, prefijoPropuesta, type ContextoCargoBaja } from '../modules/actualizadores/concursos/cargoBaja.js'
import type { FilaConcursoNormalizada } from '../modules/actualizadores/concursos/tipos.js'

const ROL = '001704821-2'
function fila(extra: Partial<FilaConcursoNormalizada> = {}): FilaConcursoNormalizada {
  return {
    origen: 'cph', hoja: 'h', filaOrigen: 2, sigla: 'HGA', motivoOrigen: 'baja', origenCrudo: 'Baja', origenDesconocido: false,
    eeBaja: '2025-10', idSialRolBaja: ROL, eeConcurso: null, eeBajaCompleto: null, eeConcursoCompleto: null, estado: 'activo',
    sinEstado: false, noProspera: false, subEstado: null, fechaBaja: null, escalafon: 'POF', puestoSolicitado: 'Médico de planta',
    puestoBaja: null, especialidadSolicitada: null, especialidadBaja: null, cambioEspecialidad: null, codigoSeguimiento: null,
    etapa: 1, tipificadorObraServicio: null, tipificadores: [], tipoCargoId: 5, especialidadId: 7, ...extra,
  }
}
function ctx(extra: Partial<ContextoCargoBaja> = {}): ContextoCargoBaja {
  return {
    cargoPorActividad: new Map(), cargoPorMapeo: new Map(), puestoPorRol: new Map(), ocupantesPorCargo: new Map(),
    padronPorRol: new Map(), cargosAbiertosPorCuil: new Map(),
    catalogos: { resolverTipoCargoId: () => null, resolverEspecialidadId: () => null },
    ...extra,
  }
}

describe('resolverCargoBaja', () => {
  it('vincula al cargo de la actividad de la persona de la baja', () => {
    const r = resolverCargoBaja(fila(), ctx({ cargoPorActividad: new Map([[ROL, 'CPH-P-00001']]) }))
    expect(r).toEqual({ tipo: 'vinculado', codigoCargo: 'CPH-P-00001', fuente: 'actividad' })
  })
  it('cae al mapeo si no hay actividad', () => {
    const r = resolverCargoBaja(fila(), ctx({ cargoPorMapeo: new Map([[ROL, 'CPH-P-00002']]) }))
    expect(r).toEqual({ tipo: 'vinculado', codigoCargo: 'CPH-P-00002', fuente: 'mapeo' })
  })
  it('la actividad manda sobre el mapeo', () => {
    const r = resolverCargoBaja(fila(), ctx({ cargoPorActividad: new Map([[ROL, 'A-1']]), cargoPorMapeo: new Map([[ROL, 'B-1']]) }))
    expect(r).toMatchObject({ tipo: 'vinculado', codigoCargo: 'A-1' })
  })
  it('un cargo ocupado solo por la misma persona sigue vinculado', () => {
    const r = resolverCargoBaja(fila(), ctx({
      cargoPorActividad: new Map([[ROL, 'CPH-P-00001']]),
      ocupantesPorCargo: new Map([['CPH-P-00001', [{ idSialRol: ROL, cuil: '20111111112' }]]]),
    }))
    expect(r.tipo).toBe('vinculado')
  })
  it('un cargo ocupado por otra persona se propone (no se vincula)', () => {
    const r = resolverCargoBaja(fila(), ctx({
      cargoPorActividad: new Map([[ROL, 'CPH-P-00001']]),
      ocupantesPorCargo: new Map([['CPH-P-00001', [{ idSialRol: '009999999-9', cuil: '20222222223' }]]]),
    }))
    expect(r).toMatchObject({ tipo: 'propuesta', motivo: 'cargo_ocupado', prefijo: 'CPH-P' })
    expect((r as any).datos).toMatchObject({ codigoCargoBaja: 'CPH-P-00001', ocupante: '009999999-9' })
  })
  it('otro rol de la misma persona (mismo cuil) no cuenta como otra persona', () => {
    const r = resolverCargoBaja(fila(), ctx({
      cargoPorActividad: new Map([[ROL, 'CPH-P-00001']]),
      padronPorRol: new Map([[ROL, { situacionRevista: 'Planta', cuil: '20111111112' }]]),
      ocupantesPorCargo: new Map([['CPH-P-00001', [{ idSialRol: '000000001-1', cuil: '20111111112' }]]]),
    }))
    expect(r.tipo).toBe('vinculado')
  })
  it('retención de cargo + otro cargo abierto → R-<cargo>', () => {
    const r = resolverCargoBaja(fila(), ctx({
      cargoPorActividad: new Map([[ROL, 'CPH-P-00001']]),
      padronPorRol: new Map([[ROL, { situacionRevista: 'Retención de Cargo', cuil: '20111111112' }]]),
      cargosAbiertosPorCuil: new Map([['20111111112', ['CPH-P-00001', 'CPH-P-00002']]]),
    }))
    expect(r).toEqual({ tipo: 'retencion', codigoCargo: 'R-CPH-P-00001', cargoRetenido: 'CPH-P-00001', fuente: 'actividad' })
  })
  it('retención de cargo en el padrón sin otro cargo abierto también va al R-', () => {
    const r = resolverCargoBaja(fila(), ctx({
      cargoPorActividad: new Map([[ROL, 'CPH-P-00001']]),
      padronPorRol: new Map([[ROL, { situacionRevista: 'Retención de cargo', cuil: '20111111112' }]]),
      cargosAbiertosPorCuil: new Map([['20111111112', ['CPH-P-00001']]]),
    }))
    expect(r).toMatchObject({ tipo: 'retencion', codigoCargo: 'R-CPH-P-00001' })
  })
  it('concurso con origen retención va al R- del cargo de la persona aunque el padrón no lo diga', () => {
    const r = resolverCargoBaja(fila({ motivoOrigen: 'retencion' }), ctx({ cargoPorActividad: new Map([[ROL, 'CPH-P-00003']]) }))
    expect(r).toMatchObject({ tipo: 'retencion', codigoCargo: 'R-CPH-P-00003', cargoRetenido: 'CPH-P-00003' })
  })
  it('baja sin cargo conocido → propuesta sin_cargo con los datos del puesto anterior', () => {
    const r = resolverCargoBaja(fila(), ctx({
      puestoPorRol: new Map([[ROL, { literalPuesto: 'Auxiliar de enfermería', especialidad: null, codigoRegistro: '85', hospitalSigla: 'HGAP' }]]),
      catalogos: { resolverTipoCargoId: () => 99, resolverEspecialidadId: () => null },
    }))
    expect(r).toMatchObject({ tipo: 'propuesta', motivo: 'sin_cargo', prefijo: 'ENF' })
    expect((r as any).datos).toMatchObject({ efector: 'HGAP', codigoRegistro: '85', tipoCargoId: 99 })
  })
  it('baja sin cargo conocido: no es automática si la baja no está confirmada', () => {
    const r = resolverCargoBaja(fila(), ctx())
    expect(r).toMatchObject({ tipo: 'propuesta', motivo: 'sin_cargo' })
    expect((r as any).automatica).toBeUndefined()
  })
  it('baja confirmada en SIAL / bajas semanales sin cargo conocido → cargo automático', () => {
    const r = resolverCargoBaja(fila(), ctx({ rolesConBajaConfirmada: new Set([ROL]) }))
    expect(r).toMatchObject({ tipo: 'propuesta', motivo: 'sin_cargo', prefijo: 'CPH-P', automatica: true })
  })
  it('baja confirmada pero sin regla de código → queda propuesta no automática', () => {
    const r = resolverCargoBaja(fila(), ctx({
      rolesConBajaConfirmada: new Set([ROL]),
      puestoPorRol: new Map([[ROL, { literalPuesto: 'x', especialidad: null, codigoRegistro: '99', hospitalSigla: null }]]),
    }))
    expect(r).toMatchObject({ tipo: 'propuesta', motivo: 'sin_regla', prefijo: null })
    expect((r as any).automatica).toBeUndefined()
  })
  it('baja confirmada con cargo ocupado por otro → sigue pidiendo aceptación', () => {
    const r = resolverCargoBaja(fila(), ctx({
      rolesConBajaConfirmada: new Set([ROL]),
      cargoPorActividad: new Map([[ROL, 'CPH-P-00001']]),
      ocupantesPorCargo: new Map([['CPH-P-00001', [{ idSialRol: '009999999-9', cuil: '20222222223' }]]]),
    }))
    expect(r).toMatchObject({ tipo: 'propuesta', motivo: 'cargo_ocupado' })
    expect((r as any).automatica).toBeUndefined()
  })
  it('ampliación o sin persona de baja → propuesta sin_baja', () => {
    expect(resolverCargoBaja(fila({ motivoOrigen: 'ampliacion' }), ctx({ cargoPorActividad: new Map([[ROL, 'X-1']]) })))
      .toMatchObject({ tipo: 'propuesta', motivo: 'sin_baja' })
    expect(resolverCargoBaja(fila({ idSialRolBaja: null }), ctx())).toMatchObject({ tipo: 'propuesta', motivo: 'sin_baja' })
  })
  it('carrera sin regla de código → propuesta no aceptable (prefijo null)', () => {
    const r = resolverCargoBaja(fila({ idSialRolBaja: null }), ctx({
      puestoPorRol: new Map(),
    }))
    expect((r as any).prefijo).toBe('CPH-P')
    const sinRegla = resolverCargoBaja(fila(), ctx({ puestoPorRol: new Map([[ROL, { literalPuesto: 'x', especialidad: null, codigoRegistro: '99', hospitalSigla: null }]]) }))
    expect(sinRegla).toMatchObject({ tipo: 'propuesta', motivo: 'sin_regla', prefijo: null })
  })
})

describe('prefijoPropuesta (criterios MSGC)', () => {
  it.each([
    ['37', 'Médico de planta', null, 'CPH-P'],
    ['37', 'Médico de guardia', null, 'CPH-G'],
    ['22', 'Médico de planta', null, 'CPH-P'],
    ['87', 'Enfermero profesional', null, 'ENF'],
    ['87', 'Enfermero profesional', 'ATP', 'ENF-ATP'],
    ['85', 'Auxiliar de enfermería', null, 'ENF'],
    ['85', 'Técnico en radiología', null, 'TEC'],
    ['83', 'Capellán', null, 'SGAII'],
    ['83', 'Chofer de funcionario', null, 'SGAII'],
    ['83', 'Auxiliar administrativo', null, 'EG'],
    ['19', 'Administrativo', null, 'EG'],
    ['65', 'Administrativo', null, 'EG'],
    ['23', 'x', null, 'SG'],
    ['60', 'x', null, 'GER'],
    ['25', 'x', null, 'AS'],
    ['16T', 'x', null, 'RM'],
    ['17B', 'x', null, 'PGAB'],
  ])('CR %s %s %s → %s', (cr, puesto, esp, esperado) => {
    expect(prefijoPropuesta(cr, puesto, esp)).toBe(esperado)
  })
})
