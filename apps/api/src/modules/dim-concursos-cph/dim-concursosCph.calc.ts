// Lógica de cálculo de estado/subEstado para DimConcursoCph.
// Misma lógica que concursosCph.calc.ts del módulo legacy, adaptada a los
// campos de DimConcursoCph (sin referencias a tablas legacy).

export interface DimConcursoCphCalcInput {
  suspendido: boolean
  // Baja / apertura — eeBaja y eeConcurso viven en el padre DimConcurso
  eeBaja: string | null
  eeConcurso: string | null
  fechaBaja: Date | null
  // Autorización
  ifAutorizacion: string | null
  fechaAutorizacion: Date | null
  sorteoJurado: Date | null
  disposicion: string | null
  // Inscripción / examen / orden de mérito
  fechaInscDesde: Date | null
  fechaInscHasta: Date | null
  inscripcionCerrada: boolean
  ordenMeritoConfirmado: boolean
  fechaExamen: Date | null
  fechaOrdenMerito: Date | null
  // IFACS / INSAL
  fechaIfacs: Date | null
  fechaInsal: Date | null
  // Designación
  eeDesignacion: string | null
  cargaDocumentacion: boolean | null
  fechaAptoMedico: Date | null
  fechaIte: Date | null
  proyectoResolucion: boolean | null
  resoALaFirma: boolean | null
  resolucionDesignacion: string | null
  fechaResolucion: Date | null
  cargoSial: string | null
  // Desierto
  dispoDesierta: string | null
  fechaDispoDesierta: Date | null
  // Validación contra el padrón
  validado: boolean
  validadoIdSialRol: string | null
  // Paso 2b — solo concursos nuevo_cargo
  autorizacionNuevoCargo?: DimAutorizacionNuevoCargoCalc
  // Paso 5b — salto por orden de mérito
  saltoPorOm?: boolean
}

import type { DimAutorizacionNuevoCargoCalc } from './dim-autorizacionNuevoCargo.js'
export type { DimAutorizacionNuevoCargoCalc }
export type DimEstadoConcursoCphCalc = 'no_iniciado' | 'activo' | 'finalizado' | 'suspendido'

export interface DimConcursoCphCalcResult {
  estado: DimEstadoConcursoCphCalc
  subEstado: string
  subEstado3: string
}

function calcEstadoBase(row: DimConcursoCphCalcInput): DimEstadoConcursoCphCalc {
  if (row.resolucionDesignacion) return 'finalizado'
  if (row.eeConcurso) return 'activo'
  return 'no_iniciado'
}

function calcSubEstado(row: DimConcursoCphCalcInput): string {
  if (row.fechaDispoDesierta && row.dispoDesierta) return 'q-desierto'
  if (row.validado) return 'o-alta sial'
  if (row.resolucionDesignacion) return 'n-designado'
  if (row.resoALaFirma) return 'm-reso a la firma'
  if (row.proyectoResolucion) return 'l-pycto de reso'
  if (row.fechaIte) return 'k-ite'
  if (row.fechaAptoMedico) return 'j-apto med'
  if (row.cargaDocumentacion) return 'i-carga docu'
  if (row.eeDesignacion) return 'h-tad'
  if (row.fechaInsal) return 'g-insal'
  if (row.saltoPorOm) return 'f-ifacs'
  if (row.fechaIfacs) return 'f-ifacs'
  if (row.ordenMeritoConfirmado || row.fechaOrdenMerito) return 'e-orden de merito'
  if (row.fechaExamen) return 'd-examen publicado'
  if (row.inscripcionCerrada) return 'd-examen publicado'
  if (row.fechaInscDesde && row.fechaInscHasta) return 'c2-inscripcion ex'
  if (row.disposicion) return 'c-dispo de llamado'
  if (row.sorteoJurado) return 'b-sorteo jur'
  if (row.autorizacionNuevoCargo === 'autorizado') return 'b-sorteo jur'
  if (row.autorizacionNuevoCargo === 'pendiente') return 'a-autzn'
  if (row.autorizacionNuevoCargo === 'sin_solicitar') return row.eeConcurso ? 'a-caratulado' : 'vacante'
  if (row.fechaAutorizacion) return 'a-autzn'
  if (row.eeConcurso && row.eeBaja) return 'a-caratulado'
  if (!row.eeBaja && !row.eeConcurso) return 'vacante'
  return 'no iniciado'
}

function calcSubEstado3(row: DimConcursoCphCalcInput): string {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  if (row.fechaDispoDesierta) return 'h-desierto'
  if (row.resolucionDesignacion) return 'g-resolucion'
  if (row.eeDesignacion) return 'f-prox. a desig'
  if (row.saltoPorOm) return 'f-prox. a desig'
  if (row.fechaExamen && hoy >= row.fechaExamen) return 'e-adjudi'
  if (row.fechaInscHasta && hoy >= row.fechaInscHasta) return 'd-etapa eval'
  if (row.disposicion) return 'c-inscripcion'
  if (row.fechaAutorizacion && row.sorteoJurado) return 'b-autorizado'
  return 'a-valid. vcte'
}

export function calcDimConcursoCph(row: DimConcursoCphCalcInput): DimConcursoCphCalcResult {
  const subEstado = calcSubEstado(row)
  const subEstado3 = calcSubEstado3(row)
  const estado: DimEstadoConcursoCphCalc = row.suspendido ? 'suspendido' : calcEstadoBase(row)
  return { estado, subEstado, subEstado3 }
}

export const DIM_SUB_ESTADOS_POR_ETAPA: Record<2 | 3 | 4 | 5, string[]> = {
  2: ['b-sorteo jur', 'c-dispo de llamado'],
  3: ['c2-inscripcion ex', 'd-examen publicado', 'e-orden de merito'],
  4: ['f-ifacs', 'g-insal'],
  5: [
    'h-tad', 'i-carga docu', 'j-apto med', 'k-ite',
    'l-pycto de reso', 'm-reso a la firma', 'n-designado', 'o-alta sial', 'q-desierto',
  ],
}

export function dimEtapaDeSubEstado(subEstado: string | null): 1 | 2 | 3 | 4 | 5 {
  const s = (subEstado ?? '').toLowerCase()
  for (const etapa of [2, 3, 4, 5] as const) {
    if (DIM_SUB_ESTADOS_POR_ETAPA[etapa].includes(s)) return etapa
  }
  return 1
}

export const DIM_SUB_ESTADO_3_SQL_PG = `
  CASE
    WHEN fecha_dispo_desierta IS NOT NULL THEN 'h-desierto'
    WHEN COALESCE(resolucion_designacion, '') <> '' THEN 'g-resolucion'
    WHEN COALESCE(ee_designacion, '') <> '' THEN 'f-prox. a desig'
    WHEN salto_om_at IS NOT NULL THEN 'f-prox. a desig'
    WHEN fecha_examen IS NOT NULL AND fecha_examen <= CURRENT_DATE THEN 'e-adjudi'
    WHEN fecha_insc_hasta IS NOT NULL AND fecha_insc_hasta <= CURRENT_DATE THEN 'd-etapa eval'
    WHEN COALESCE(disposicion, '') <> '' THEN 'c-inscripcion'
    WHEN fecha_autorizacion IS NOT NULL AND sorteo_jurado IS NOT NULL THEN 'b-autorizado'
    ELSE 'a-valid. vcte'
  END
`
