import { describe, it, expect } from 'vitest'
import { resolverCargoBaja, prefijoPropuesta, claveVacante, type ContextoCargoBaja } from '../modules/actualizadores/concursos/cargoBaja.js'
import type { FilaConcursoNormalizada } from '../modules/actualizadores/concursos/tipos.js'

const ROL = '001704821-2'
function fila(extra: Partial<FilaConcursoNormalizada> = {}): FilaConcursoNormalizada {
  return {
    origen: 'cph', hoja: 'h', filaOrigen: 2, sigla: 'HGA', motivoOrigen: 'baja', origenCrudo: 'Baja', origenDesconocido: false,
    eeBaja: '2026-10', idSialRolBaja: ROL, eeConcurso: null, eeBajaCompleto: null, eeConcursoCompleto: null, estado: 'activo',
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

describe('concursos nuevos: decisiones previas a la subida', () => {
  const guardia = (extra: Partial<FilaConcursoNormalizada> = {}) =>
    fila({ motivoOrigen: 'ampliacion', idSialRolBaja: null, sigla: 'HGACA', puestoSolicitado: 'ESPECIALISTA EN LA GUARDIA MEDICO', tipoCargoId: 134, especialidadId: 77, ...extra })
  const conLibres = (codigos: string[]) => ctx({ vacantesLibres: new Map([[claveVacante('HGACA', 134, 77), codigos]]) })
  it('un concurso suspendido no crea cargo: se descarta solo', () => {
    const r = resolverCargoBaja(guardia({ estado: 'suspendido' }), ctx())
    expect(r).toMatchObject({ tipo: 'propuesta', descartada: true })
    expect((r as any).detalle).toContain('suspendido')
  })
  it('una baja confirmada sin cargo pero suspendida también se descarta', () => {
    const c = ctx({ rolesConBajaConfirmada: new Set([ROL]) })
    expect(resolverCargoBaja(fila({ estado: 'suspendido' }), c)).toMatchObject({ tipo: 'propuesta', descartada: true })
  })
  it('sin expediente de baja ni de concurso no se propone cargo: se descarta solo', () => {
    const r = resolverCargoBaja(guardia({ eeBaja: null, eeConcurso: null }), conLibres(['CPH-G-07289']))
    expect(r).toMatchObject({ tipo: 'propuesta', descartada: true })
    expect((r as any).detalle).toContain('Sin expediente')
    // y no consume la vacante libre
    expect(resolverCargoBaja(guardia(), conLibres(['CPH-G-07289']))).toMatchObject({ tipo: 'vinculado', codigoCargo: 'CPH-G-07289' })
  })
  it('"CARGO POU" no es un expediente: sin otro respaldo se descarta', () => {
    expect(resolverCargoBaja(fila({ motivoOrigen: 'ampliacion', idSialRolBaja: null, eeBaja: 'CARGO POU', eeConcurso: null }), ctx()))
      .toMatchObject({ tipo: 'propuesta', descartada: true })
  })
  it('un expediente de concurso solo alcanza como respaldo', () => {
    const r = resolverCargoBaja(fila({ motivoOrigen: 'ampliacion', idSialRolBaja: null, eeBaja: null, eeConcurso: '2026-34426133' }), ctx())
    expect(r).toMatchObject({ tipo: 'propuesta', motivo: 'sin_baja' })
    expect((r as any).descartada).toBeUndefined()
  })
  it('concurso anterior a 2026 se descarta; el año es el del expediente más reciente', () => {
    expect(resolverCargoBaja(guardia({ eeBaja: '2022-32630932', eeConcurso: '2022-34426133' }), ctx())).toMatchObject({ descartada: true })
    const mixto = resolverCargoBaja(fila({ motivoOrigen: 'ampliacion', idSialRolBaja: null, eeBaja: '2025-1234567', eeConcurso: '2026-7654321' }), ctx())
    expect((mixto as any).descartada).toBeUndefined()
  })
  it('ampliación de guardia con vacante libre en el mismo puesto: se vincula, no se propone un cargo', () => {
    const c = conLibres(['CPH-G-07289', 'CPH-G-07290'])
    expect(resolverCargoBaja(guardia(), c)).toEqual({ tipo: 'vinculado', codigoCargo: 'CPH-G-07289', fuente: 'vacante' })
    expect(resolverCargoBaja(guardia(), c)).toEqual({ tipo: 'vinculado', codigoCargo: 'CPH-G-07290', fuente: 'vacante' })
    expect(resolverCargoBaja(guardia(), c)).toMatchObject({ tipo: 'propuesta', motivo: 'sin_baja', descartada: true })
  })
  it('una vacante libre de otro hospital o especialidad no se usa', () => {
    const c = ctx({ vacantesLibres: new Map([[claveVacante('HGAT', 134, 77), ['CPH-G-1']], [claveVacante('HGACA', 134, 99), ['CPH-G-2']]]) })
    expect(resolverCargoBaja(guardia(), c)).toMatchObject({ tipo: 'propuesta', descartada: true })
  })
  it('fuera de la guardia no se vincula sola: queda propuesta con la pista de las vacantes libres', () => {
    const f = fila({ motivoOrigen: 'ampliacion', idSialRolBaja: null, sigla: 'HGACD', tipoCargoId: 5, especialidadId: 7 })
    const r = resolverCargoBaja(f, ctx({ vacantesLibres: new Map([[claveVacante('HGACD', 5, 7), ['CPH-P-10398']]]) }))
    expect(r).toMatchObject({ tipo: 'propuesta', motivo: 'sin_baja', prefijo: 'CPH-P' })
    expect((r as any).detalle).toContain('CPH-P-10398')
  })
  it('baja confirmada sin cargo de guardia: toma una vacante libre y mapea el rol (no crea cargo)', () => {
    const c = ctx({ rolesConBajaConfirmada: new Set([ROL]), vacantesLibres: new Map([[claveVacante('HGACA', 134, 77), ['CPH-G-07289']]]) })
    const r = resolverCargoBaja(guardia({ motivoOrigen: 'baja', idSialRolBaja: ROL }), c)
    expect(r).toEqual({ tipo: 'vinculado', codigoCargo: 'CPH-G-07289', fuente: 'vacante', mapearRol: ROL })
  })
  it('guardia sin vacante libre: no se crea el cargo, el concurso no se carga (se descarta solo)', () => {
    const r = resolverCargoBaja(guardia(), ctx())
    expect(r).toMatchObject({ tipo: 'propuesta', descartada: true, prefijo: 'CPH-G' })
    expect((r as any).detalle).toContain('norma POU')
    const conBaja = resolverCargoBaja(guardia({ motivoOrigen: 'baja', idSialRolBaja: ROL }), ctx({ rolesConBajaConfirmada: new Set([ROL]) }))
    expect(conBaja).toMatchObject({ tipo: 'propuesta', descartada: true })
    expect((conBaja as any).automatica).toBeUndefined()
  })
  it('la guardia con el cargo de la baja ocupado por otra persona tampoco crea cargo', () => {
    const r = resolverCargoBaja(guardia({ motivoOrigen: 'baja', idSialRolBaja: ROL }), ctx({
      cargoPorActividad: new Map([[ROL, 'CPH-G-00001']]),
      ocupantesPorCargo: new Map([['CPH-G-00001', [{ idSialRol: '009999999-9', cuil: '20222222223' }]]]),
    }))
    expect(r).toMatchObject({ tipo: 'propuesta', descartada: true })
  })
  it('la especialidad del padrón vacía no pisa la del Excel', () => {
    const catalogos = { resolverTipoCargoId: () => 134, resolverEspecialidadId: (_t: number | null, n: string | null | undefined) => (n === 'PSIQUIATRIA' ? 48 : null) }
    const c = ctx({
      catalogos, rolesConBajaConfirmada: new Set([ROL]),
      puestoPorRol: new Map([[ROL, { literalPuesto: 'especialista en la guardia medico', especialidad: '', codigoRegistro: '37', hospitalSigla: 'HEPTA' }]]),
    })
    const r = resolverCargoBaja(fila({ motivoOrigen: 'baja', especialidadSolicitada: 'PSIQUIATRIA', tipoCargoId: 134 }), c)
    expect((r as any).datos).toMatchObject({ especialidad: 'PSIQUIATRIA', especialidadId: 48 })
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
