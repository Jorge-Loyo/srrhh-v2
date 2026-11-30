// Autorización de apertura para concursos dim de cargo nuevo (CPH).
// Misma lógica que autorizacionNuevoCargo.ts del módulo legacy.
import { AppError } from '../../shared/errors/AppError.js'
import { MOTIVO_CONCURSO_NUEVO_CARGO } from '../cargos/concursoActivo.regla.js'
import type { DimPatchConcursoCphBody } from './dim-concursos-cph.schema.js'
export type DimAutorizacionNuevoCargoCalc = 'sin_solicitar' | 'pendiente' | 'autorizado'

export interface DimConcursoBaseAutorizable {
  motivoOrigen?: string | null
  eeCreacion?: string | null  // equivalente a autorizadoAt: si tiene ee_creacion fue autorizado
}

export function dimExcluirNuevoCargoSinAutorizar() {
  return {
    OR: [
      { motivoOrigen: { not: MOTIVO_CONCURSO_NUEVO_CARGO } },
      { eeCreacion: { not: null } },
    ],
  }
}

export const DIM_CAMPOS_ETAPA_2_EN_ADELANTE = [
  'fechaAutorizacion', 'sorteoJurado', 'tipoGestion', 'disposicion',
  'fechaInscDesde', 'fechaInscHasta', 'fechaExamen', 'fechaOrdenMerito', 'qInscriptos',
  'ifacs', 'fechaIfacs', 'insal', 'fechaInsal', 'insalAceptado', 'insalRechazados', 'inscriptoReservadoId',
  'eeDesignacion', 'cargaDocumentacion', 'fechaAptoMedico', 'fechaIte',
  'proyectoResolucion', 'resoALaFirma', 'resolucionDesignacion', 'fechaResolucion', 'cargoSial', 'personaDesignadaId',
  'dispoDesierta', 'fechaDispoDesierta',
] as const satisfies readonly (keyof DimPatchConcursoCphBody)[]

export function dimAutorizacionParaCalc(
  concurso: DimConcursoBaseAutorizable | null | undefined,
  opts: { pendiente: boolean; autoAprobar: boolean },
): DimAutorizacionNuevoCargoCalc | undefined {
  if (!concurso || concurso.motivoOrigen !== MOTIVO_CONCURSO_NUEVO_CARGO) return undefined
  if (concurso.eeCreacion != null || opts.autoAprobar) return 'autorizado'
  return opts.pendiente ? 'pendiente' : 'sin_solicitar'
}

export const DIM_MENSAJE_BLOQUEO_ETAPA_2 =
  'El concurso necesita la autorización de SGRASV para avanzar a la Etapa 2'

export function dimEsNuevoCargoSinAutorizar(c: DimConcursoBaseAutorizable | null | undefined): boolean {
  return !!c && c.motivoOrigen === MOTIVO_CONCURSO_NUEVO_CARGO && !c.eeCreacion
}

export function dimCamposEtapa2EnBody(body: DimPatchConcursoCphBody): string[] {
  return DIM_CAMPOS_ETAPA_2_EN_ADELANTE.filter((k) => body[k] !== undefined)
}

export function dimValidarBloqueoEtapa2(
  concurso: DimConcursoBaseAutorizable | null | undefined,
  body: DimPatchConcursoCphBody,
): void {
  if (!dimEsNuevoCargoSinAutorizar(concurso)) return
  if (dimCamposEtapa2EnBody(body).length === 0) return
  throw AppError.conflict(DIM_MENSAJE_BLOQUEO_ETAPA_2)
}

export interface DimDecisionAperturaInput {
  concurso: DimConcursoBaseAutorizable | null | undefined
  eeConcurso: string | null | undefined
  ifAutorizacion?: string | null | undefined
  tocaEtapa1: boolean
  pendienteAutorizacion: boolean
  requiereAutorizacionDoble: boolean
  tieneCambioProtegido: boolean
}

export function dimDebeSolicitarAperturaNuevoCargo(i: DimDecisionAperturaInput): boolean {
  return (
    dimEsNuevoCargoSinAutorizar(i.concurso) &&
    i.tocaEtapa1 &&
    !i.requiereAutorizacionDoble &&
    !i.tieneCambioProtegido &&
    !i.pendienteAutorizacion &&
    !!i.eeConcurso
  )
}
