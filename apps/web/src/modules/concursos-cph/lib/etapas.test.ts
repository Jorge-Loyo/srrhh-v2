import { describe, it, expect } from 'vitest'
import { etapaActual, pasoConcurso } from './etapas'
import { subEstadoLabel, formatearSubEstado } from './labels'

describe('etapaActual', () => {
  it('un desierto vuelve a "no iniciado": etapa 1', () => {
    expect(etapaActual('q-desierto')).toBe(1)
  })

  it('mantiene el resto de las etapas', () => {
    expect(etapaActual(null)).toBe(1)
    expect(etapaActual('a-caratulado')).toBe(1)
    expect(etapaActual('b-sorteo jur')).toBe(2)
    expect(etapaActual('d-examen publicado')).toBe(3)
    expect(etapaActual('G-INSAL')).toBe(4)
    expect(etapaActual('o-alta sial')).toBe(5)
  })
})

// Casos reales de los Excel del Actualizador (Seguimiento Concursos CPH / GO CONCURSOS ENF-TEC-SERV).
describe('pasoConcurso: CPH (SUB ESTADO a…q)', () => {
  const cph = (subEstado: string | null, etapa: number | null = 2) => pasoConcurso({ tipo: 'cph', subEstado, etapa })
  it('paso por sub-estado', () => {
    expect(cph('a-caratulado', 1)).toEqual({ paso: 1 })
    expect(cph('no iniciado', 1)).toEqual({ paso: 1 })
    expect(cph('a-autzn')).toEqual({ paso: 2 })
    expect(cph('b-sorteo jur')).toEqual({ paso: 2 })
    expect(cph('c-dispo de llamado')).toEqual({ paso: 2 })
    expect(cph('c2-inscripcion ex')).toEqual({ paso: 3 })
    expect(cph('d-examen publicado')).toEqual({ paso: 3 })
    expect(cph('e-orden de merito')).toEqual({ paso: 3 })
    expect(cph('f-ifacs')).toEqual({ paso: 4 })
    expect(cph('g-insal')).toEqual({ paso: 4 })
    for (const s of ['h-tad', 'i-carga docu', 'j-apto med', 'k-ite', 'l-pycto de reso', 'm-reso a la firma', 'n-designado', 'o-alta sial']) {
      expect(cph(s)).toEqual({ paso: 5 })
    }
  })
  it('un h-tad con etapa 1 en la base (fila real) va al paso 5', () => {
    expect(cph('h-tad', 1)).toEqual({ paso: 5 })
  })
  it('q-desierto vuelve al paso 1', () => {
    expect(cph('q-desierto', 2)).toEqual({ paso: 1 })
  })
  it('p-suspendido con etapa 1 (ETAPA TABLERO "valid. vacan"): paso 1', () => {
    expect(cph('p-suspendido', 1)).toEqual({ paso: 1 })
  })
  it('p-suspendido con etapa 2: no se inventa el paso, solo se sabe que pasó el 1', () => {
    expect(cph('p-suspendido', 2)).toEqual({ paso: null, minimo: 2 })
  })
  it('sin sub-estado ni etapa: paso 1', () => {
    expect(cph(null, null)).toEqual({ paso: 1 })
  })
})

describe('pasoConcurso: CEETPS (sub-estado numerado)', () => {
  const ce = (subEstado: string | null, etapa: number | null = null) => pasoConcurso({ tipo: 'ceetps', subEstado, etapa })
  it('paso por sub-estado numerado', () => {
    expect(ce('0- caratular')).toEqual({ paso: 1 })
    expect(ce('2 - autorizado')).toEqual({ paso: 2 })
    expect(ce('3 - dispo llamado')).toEqual({ paso: 2 })
    expect(ce('4 - ifacs')).toEqual({ paso: 4 })
    expect(ce('5 - insal')).toEqual({ paso: 4 })
    expect(ce('6 - tad')).toEqual({ paso: 5 })
    expect(ce('7 - dispo designación')).toEqual({ paso: 5 })
    expect(ce('8 - finalizado')).toEqual({ paso: 5 })
  })
  it('sub-estado vacío: usa dim_concurso.etapa', () => {
    expect(ce('vacante a validar', 1)).toEqual({ paso: 1 })
    expect(ce(null, 2)).toEqual({ paso: null, minimo: 2 })
    expect(ce('activo', 4)).toEqual({ paso: 4 })
  })
  it("'a-caratulado' es el valor por defecto: con etapa 2 o más manda la etapa real", () => {
    expect(ce('a-caratulado', 2)).toEqual({ paso: 2 })
    expect(ce('a-caratulado', 3)).toEqual({ paso: 3 })
    expect(ce('a-caratulado', 5)).toEqual({ paso: 5 })
    expect(ce('A-Caratulado', 4)).toEqual({ paso: 4 })
  })
  it("'a-caratulado' en etapa 1 o sin etapa sigue siendo el paso 1", () => {
    expect(ce('a-caratulado', 1)).toEqual({ paso: 1 })
    expect(ce('a-caratulado', null)).toEqual({ paso: 1 })
  })
})

describe('formato único del sub-estado', () => {
  it('CPH y CEETPS con primera letra en mayúscula', () => {
    expect(subEstadoLabel('f-ifacs')).toBe('F — IFACS')
    expect(subEstadoLabel('p-suspendido')).toBe('P — Suspendido')
    expect(subEstadoLabel('P-suspendido')).toBe('P — Suspendido')
    expect(subEstadoLabel('q-desierto')).toBe('Q — Desierto')
    expect(subEstadoLabel('no iniciado')).toBe('No iniciado')
    expect(formatearSubEstado('2 - autorizado')).toBe('2 — Autorizado')
    expect(formatearSubEstado('6 - tad')).toBe('6 — TAD')
    expect(formatearSubEstado('0- caratular')).toBe('0 — Caratular')
    expect(formatearSubEstado('7 - dispo designación')).toBe('7 — Dispo designación')
    expect(formatearSubEstado('vacante a validar')).toBe('Vacante a validar')
  })
  it('sin valor: guion', () => {
    expect(subEstadoLabel(null)).toBe('—')
  })
})
