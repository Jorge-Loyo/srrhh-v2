import { describe, it, expect } from 'vitest'
import {
  aplicarCambio, armarBody, erroresDeCompletitud, especialidadesDePuesto, formInicial, motivoSoloLectura, puestosDeCarrera,
  type CatalogosEtapa1, type ConcursoDimDetalle,
} from './etapa1'

const cat: CatalogosEtapa1 = {
  efectores: [{ sigla: 'HGAIP', nombre: 'Hospital' }, { sigla: 'HGNPM', nombre: null }],
  carreras: [
    { codigoRegistro: '87', litCodReg: 'Enfermería', tipoConcurso: 'ceetps' },
    { codigoRegistro: '37', litCodReg: 'CPH', tipoConcurso: 'cph' },
  ],
  puestos: [
    { id: 10, nombre: 'Enfermero', codigoRegistro: '87', prefijosPermitidos: ['ENF', 'ENF-ATP'] },
    { id: 20, nombre: 'Médico', codigoRegistro: '37', prefijosPermitidos: ['CPH-G', 'CPH-P'] },
  ],
  especialidades: [{ id: 200, nombre: 'Cardiología', tipoCargoid: 20 }],
}

function concurso(over: Partial<ConcursoDimDetalle> = {}): ConcursoDimDetalle {
  return {
    id: 'c1', tipo: 'ceetps', estado: 'activo', etapa: 1, version: '2026-12-01T10:00:00.000Z', motivoOrigen: 'alta_por_baja',
    efector: 'HGAIP', efectorRel: null, codigoRegistro: '87', codigoCargo: 'ENF-00100', eeBaja: 'EX-B', eeCreacion: null,
    eeConcurso: 'EX-1', observaciones: null, etapa1: true, etapaActual: 1,
    puesto: { id: 10, nombre: 'Enfermero' }, especialidadConcurso: null, carrera: null, cargo: null,
    baja: { persona: null, tipoBaja: null, docRespaldatoria: null, partidaPresupuestaria: null, cargaHoraria: null, fechaPaseParalelo: null, fechaBaja: null },
    documentoOrigen: 'EX-B', autorizacion: { pendiente: null, ultimaRechazada: null }, historialAutorizaciones: [],
    esNoConcursable: false, otroConcursoAbierto: null, cargoNoVigente: false,
    cph: null, ceetps: { ifAutorizacion: 'IF-1' },
    ...over,
  }
}

describe('cascada carrera → puesto → especialidad', () => {
  it('puestos de la carrera (el CR 22 usa los del 37)', () => {
    expect(puestosDeCarrera(cat, '87').map((p) => p.id)).toEqual([10])
    expect(puestosDeCarrera(cat, '22').map((p) => p.id)).toEqual([20])
  })
  it('al cambiar de carrera se vacían puesto y especialidad que ya no valen', () => {
    const f = { ...formInicial(concurso()), tipoCargoId: 10, especialidadId: null }
    const n = aplicarCambio(cat, f, { codigoRegistro: '37' })
    expect(n.tipoCargoId).toBeNull()
    expect(n.transformar).toBe(false)
  })
  it('al cambiar de puesto se vacía la especialidad ajena', () => {
    const f = { ...formInicial(concurso({ codigoRegistro: '37' })), tipoCargoId: 20, especialidadId: 200 }
    expect(aplicarCambio(cat, f, { tipoCargoId: 20 }).especialidadId).toBe(200)
    expect(aplicarCambio({ ...cat, puestos: [...cat.puestos, { id: 21, nombre: 'Otro', codigoRegistro: '37', prefijosPermitidos: [] }] }, f, { tipoCargoId: 21 }).especialidadId).toBeNull()
  })
  it('especialidades del puesto', () => {
    expect(especialidadesDePuesto(cat, 20).map((e) => e.id)).toEqual([200])
    expect(especialidadesDePuesto(cat, null)).toEqual([])
  })
})

describe('completitud', () => {
  it('pide expediente, efector, carrera, puesto y especialidad si el puesto la tiene', () => {
    const f = formInicial(concurso({ eeConcurso: null, codigoRegistro: '37', puesto: { id: 20, nombre: 'Médico' } }))
    expect(erroresDeCompletitud(f, cat)).toEqual(['Cargá el expediente de concurso', 'Elegí la especialidad'])
    expect(erroresDeCompletitud({ ...f, eeConcurso: 'EX', especialidadId: 200 }, cat)).toEqual([])
  })
  it('transformar exige prefijo', () => {
    expect(erroresDeCompletitud({ ...formInicial(concurso()), transformar: true }, cat)).toEqual(['Elegí el prefijo del cargo nuevo'])
  })
})

describe('armarBody', () => {
  it('sin cambios manda solo versión y expediente', () => {
    const c = concurso()
    expect(armarBody(formInicial(c), c)).toEqual({ version: c.version, eeConcurso: 'EX-1' })
  })
  it('manda solo lo que cambió y la transformación pedida', () => {
    const c = concurso()
    const f = { ...formInicial(c), efector: 'HGNPM', ifAutorizacion: 'IF-2', transformar: true, prefijo: 'ENF-ATP' }
    expect(armarBody(f, c)).toEqual({ version: c.version, eeConcurso: 'EX-1', ifAutorizacion: 'IF-2', efector: 'HGNPM', transformar: { prefijo: 'ENF-ATP' } })
  })
})

describe('división en 2 cargos ENF-ATP', () => {
  it('exige el segundo expediente, distinto del primero', () => {
    const f = { ...formInicial(concurso()), dividir: true }
    expect(erroresDeCompletitud(f, cat)).toEqual(['Cargá el segundo expediente de concurso'])
    expect(erroresDeCompletitud({ ...f, expediente2: 'EX-1' }, cat)).toEqual(['Los dos expedientes de concurso deben ser distintos'])
    expect(erroresDeCompletitud({ ...f, expediente2: 'EX-2' }, cat)).toEqual([])
  })
  it('arma division con los dos expedientes y no manda transformar', () => {
    const c = concurso()
    const f = { ...formInicial(c), dividir: true, expediente2: ' EX-2 ', transformar: true, prefijo: 'ENF-ATP' }
    expect(armarBody(f, c)).toEqual({ version: c.version, eeConcurso: 'EX-1', division: { expedientes: ['EX-1', 'EX-2'] } })
  })
})
describe('motivoSoloLectura', () => {
  const p = { puedeEditar: true, esSgrasv: false }
  it('editable en etapa 1', () => expect(motivoSoloLectura(concurso(), p)).toBeNull())
  it('sin permiso, cerrado, no concursable, cargo no vigente', () => {
    expect(motivoSoloLectura(concurso(), { ...p, puedeEditar: false })).toMatch(/permiso/)
    expect(motivoSoloLectura(concurso({ estado: 'suspendido' }), p)).toMatch(/suspendido/)
    expect(motivoSoloLectura(concurso({ esNoConcursable: true }), p)).toMatch(/no se concursa/)
    expect(motivoSoloLectura(concurso({ cargoNoVigente: true }), p)).toMatch(/no está vigente/)
  })
  it('con autorización pendiente solo edita SGRASV', () => {
    const pend = { ...concurso().autorizacion, pendiente: { id: 'a', estado: 'pendiente' as const, paso: 'sgrasv' as const, cambios: [], observaciones: null, solicitadaPor: null, resueltaPor: null, createdAt: '' } }
    expect(motivoSoloLectura(concurso({ autorizacion: pend }), p)).toMatch(/pendiente/)
    expect(motivoSoloLectura(concurso({ autorizacion: pend }), { ...p, esSgrasv: true })).toBeNull()
  })
})
