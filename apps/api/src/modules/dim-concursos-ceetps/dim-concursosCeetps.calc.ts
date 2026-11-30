// Lógica de cálculo de estado/subEstado para DimConcursoCeetps.
import type { DimAutorizacionNuevoCargoCalc } from '../dim-concursos-cph/dim-autorizacionNuevoCargo.js'

export interface DimConcursoCeetpsCalcInput {
  suspendido: boolean
  // Apertura — viven en el padre DimConcurso
  eeBaja: string | null
  eeConcurso: string | null
  fechaBaja: Date | null
  // Autorización
  ifAutorizacion: string | null
  fechaAutorizacion: Date | null
  // Llamado
  dispoLlamado: string | null
  // Inscripción / examen / OM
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
  expedienteDesignacion: string | null
  dispoDesignacion: string | null
  resolucionDesignacion: string | null
  altaSial: boolean | null
  // Desierto
  dispoDesierta: string | null
  fechaDispoDesierta: Date | null
  // Paso 2b — solo concursos nuevo_cargo
  autorizacionNuevoCargo?: DimAutorizacionNuevoCargoCalc
}

export type DimEstadoConcursoCeetpsCalc = 'no_iniciado' | 'autorizado' | 'activo' | 'finalizado' | 'suspendido'

export interface DimConcursoCeetpsCalcResult {
  estado: DimEstadoConcursoCeetpsCalc
  subEstado: string
}

function calcEstadoBase(row: DimConcursoCeetpsCalcInput): DimEstadoConcursoCeetpsCalc {
  if (row.resolucionDesignacion) return 'finalizado'
  if (row.eeConcurso) return 'activo'
  if (row.fechaAutorizacion || row.ifAutorizacion) return 'autorizado'
  return 'no_iniciado'
}

function calcSubEstado(row: DimConcursoCeetpsCalcInput): string {
  if (row.fechaDispoDesierta && row.dispoDesierta) return 'k-desierto'
  if (row.altaSial) return 'j-alta sial'
  if (row.resolucionDesignacion) return 'i-designado'
  if (row.dispoDesignacion) return 'h-dispo designacion'
  if (row.expedienteDesignacion) return 'g-expediente desig'
  if (row.fechaInsal) return 'f-insal'
  if (row.fechaIfacs) return 'e-ifacs'
  if (row.ordenMeritoConfirmado || row.fechaOrdenMerito) return 'd-orden de merito'
  if (row.fechaExamen) return 'c-examen publicado'
  if (row.inscripcionCerrada) return 'c-examen publicado'
  if (row.fechaInscDesde && row.fechaInscHasta) return 'b2-inscripcion ex'
  if (row.dispoLlamado) return 'b-dispo llamado'
  if (row.autorizacionNuevoCargo === 'pendiente') return 'a-autzn'
  if (row.autorizacionNuevoCargo === 'sin_solicitar') return row.eeConcurso ? 'a-caratulado' : 'vacante'
  if (row.eeConcurso) return 'a-caratulado'
  if (row.fechaAutorizacion || row.ifAutorizacion) return 'a-autzn'
  if (!row.eeBaja && !row.eeConcurso) return 'vacante'
  return 'no iniciado'
}

export function calcDimConcursoCeetps(row: DimConcursoCeetpsCalcInput): DimConcursoCeetpsCalcResult {
  const subEstado = calcSubEstado(row)
  const estado: DimEstadoConcursoCeetpsCalc = row.suspendido ? 'suspendido' : calcEstadoBase(row)
  return { estado, subEstado }
}
