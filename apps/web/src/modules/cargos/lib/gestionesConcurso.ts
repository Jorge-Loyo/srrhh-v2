// Documentos de inicio de concursos: tipos del endpoint /api/v1/dim-gestiones-concurso y
// adaptador de sus datos dim al objeto que esperan getCasoCph/getCasoCeetps.
import type { ConcursoCph, ConcursoCeetps } from '@srrhh/types'

export type TipoGestion = 'alta_por_baja' | 'ampliacion' | 'retencion_de_cargo' | 'cobertura_dotacion'

export type EstadoGestion =
  | 'no_iniciado'
  | 'autorizado'
  | 'activo'
  | 'finalizado'
  | 'suspendido'
  | 'autorizada_director'
  | 'aprobada'
  | 'rechazada'

export const LABEL_TIPO_GESTION: Record<TipoGestion, string> = {
  alta_por_baja: 'Alta por baja',
  ampliacion: 'Ampliación',
  retencion_de_cargo: 'Retención de cargo',
  cobertura_dotacion: 'Cobertura de dotación',
}

export const LABEL_ESTADO_GESTION: Record<EstadoGestion, string> = {
  no_iniciado: 'No iniciado',
  autorizado: 'Autorizado',
  activo: 'Activo',
  finalizado: 'Finalizado',
  suspendido: 'Suspendido',
  autorizada_director: 'Autorizada por el director',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
}

export interface GestionConcursoFila {
  id: string
  createdAt: string
  tipo: TipoGestion
  documentoOrigen: string | null
  codigoCargo: string | null
  puesto: string | null
  especialidad: string | null
  efector: { sigla: string; nombre: string | null }
  carrera: { codigoRegistro: string; litCodReg: string | null } | null
  concurso: { id: string; estado: string; tipo: 'cph' | 'ceetps' } | null
  /** ¿La baja ya figura en Bajas SIAL? null = no aplica (cobertura, ampliación) o sin dato. */
  enBajaSial: boolean | null
  estado: EstadoGestion
  tieneAutorizacion: boolean
  expediente: string | null
}

export interface GestionesConcursoPage {
  rows: GestionConcursoFila[]
  total: number
  page: number
  limit: number
  pages: number
}

export type CampoDocumento = [string, string]
/** Contenido de un PDF de validación / autorización: intro, cuadro rojo, cierre y cuadro verde (solo autorización). */
export interface SeccionDocumento {
  intro: string
  boxTitulo: string
  campos: CampoDocumento[]
  cierre: string
  camposVerde?: CampoDocumento[]
  pie?: string
}
export interface DocumentoEditado {
  contenido: SeccionDocumento
  updatedAt: string
}
/** Motivo del documento: cambia el texto "La presente procesa el registro de la baja de:" y el cuadro rojo. */
export type MotivoDocumento = 'baja' | 'retencion' | 'cobertura' | 'ampliacion'

export interface GestionDocumentosDto {
  concursoId: string
  concursoTipo: 'cph' | 'ceetps'
  motivoOrigen: string | null
  codigoCargo: string | null
  /** Enfermeros (carrera 87): ATP 18 hs, ATC 35 hs. */
  cargaHoraria: number | null
  regimenEnfermeria: 'ATP' | 'ATC' | null
  editados: { validacion: DocumentoEditado | null; autorizacion: DocumentoEditado | null }
  efector: { sigla: string; nombre: string | null }
  codigoRegistro: string | null
  puesto: string | null
  especialidad: string | null
  puestoSolicitado: string | null
  especialidadSolicitada: string | null
  persona: { cuil: string; apellidoNombre: string } | null
  eeBaja: string | null
  fechaBaja: string | null
  tipoBaja: string | null
  partidaPresupuestaria: string | null
  eeConcurso: string | null
  fechaAutorizacion: string | null
  cantidadCargos: number | null
  esSuplente: boolean
  esJefatura: boolean
  /** ENF 35 hs dividido en dos cargos de 18 hs: los expedientes de concurso de cada uno. */
  expedientesDivision?: { codigoCargo: string | null; eeConcurso: string | null }[]
  tieneAutorizacion: boolean
}

/** Motivo del documento a partir del tipo de gestión y del motivo de origen del concurso. */
export function motivoDocumento(dto: Pick<GestionDocumentosDto, 'motivoOrigen'>, g: GestionRef): MotivoDocumento {
  const m = (dto.motivoOrigen ?? '').toLowerCase()
  if (g.tipo === 'cobertura_dotacion' || m.startsWith('cobertura')) return 'cobertura'
  if (g.tipo === 'retencion_de_cargo' || m.startsWith('retencion')) return 'retencion'
  if (g.tipo === 'ampliacion' || m === 'ampliacion') return 'ampliacion'
  return 'baja'
}

function unificadorPuesto(dto: GestionDocumentosDto): string | null {
  if (dto.esSuplente) return 'Suplente de Guardia'
  if (dto.esJefatura) return 'Jefaturas'
  return null
}

export type GestionRef = Pick<GestionConcursoFila, 'id' | 'tipo'>

/** Arma el ConcursoCph que espera getCasoCph a partir del DTO dim de la gestión (id = id de la gestión). */
export function dimDocAConcursoCph(dto: GestionDocumentosDto, g: GestionRef): ConcursoCph {
  return {
    id: g.id,
    puestoSolicitado: dto.puestoSolicitado,
    especialidadSolicitada: dto.especialidadSolicitada,
    eeBaja: dto.eeBaja,
    fechaBaja: dto.fechaBaja,
    eeConcurso: dto.eeConcurso,
    fechaAutorizacion: dto.fechaAutorizacion,
    cantidadCargos: dto.cantidadCargos ?? 1,
    hospital: { sigla: dto.efector.sigla, nombre: dto.efector.nombre },
    concurso: {
      origen: motivoDocumento(dto, g) === 'cobertura' ? 'Cobertura Dotación' : '',
      persona: dto.persona ?? undefined,
      baja: { tipoBaja: dto.tipoBaja, partidaPresupuestaria: dto.partidaPresupuestaria, fechaBaja: dto.fechaBaja, eeBaja: dto.eeBaja },
      cargo: {
        literalPuesto: dto.puesto ?? '',
        especialidadPuesto: dto.especialidad ? { nombre: dto.especialidad } : null,
        especialidadLegacy: dto.especialidad,
        unificadorPuesto: unificadorPuesto(dto),
      },
    },
  } as unknown as ConcursoCph
}

/** Arma el ConcursoCeetps que espera getCasoCeetps a partir del DTO dim de la gestión. */
export function dimDocAConcursoCeetps(dto: GestionDocumentosDto, g: GestionRef): ConcursoCeetps {
  // ENF 35 hs abierto en dos cargos de 18 hs: el documento lleva los dos expedientes de concurso y la cantidad 2.
  // La baja fue de 35 hs (Enfermero ATC); los dos cargos nuevos son de 18 hs.
  const division = (dto.expedientesDivision ?? []).filter((e) => e.eeConcurso)
  const abierto2x18 = dto.codigoRegistro === '87' && division.length >= 2
  return {
    id: g.id,
    puestoSolicitado: dto.puestoSolicitado,
    expedienteConcurso: abierto2x18 ? division[0]!.eeConcurso : dto.eeConcurso,
    expedienteConcurso2: abierto2x18 ? division[1]!.eeConcurso : undefined,
    fechaAutorizacion: dto.fechaAutorizacion,
    cantidadCargos: abierto2x18 ? division.length : dto.cantidadCargos ?? 1,
    cargaHoraria: abierto2x18 ? 35 : dto.cargaHoraria,
    regimenEnfermeria: abierto2x18 ? 'ATC' : dto.regimenEnfermeria,
    apertura2x18: abierto2x18,
    hospital: { sigla: dto.efector.sigla, nombre: dto.efector.nombre },
    concurso: {
      origen: motivoDocumento(dto, g) === 'cobertura' ? 'Cobertura Dotación' : '',
      persona: dto.persona ?? undefined,
      baja: { tipoBaja: dto.tipoBaja, partidaPresupuestaria: dto.partidaPresupuestaria, fechaBaja: dto.fechaBaja, eeBaja: dto.eeBaja },
      cargo: {
        literalPuesto: dto.puesto ?? '',
        especialidadLegacy: dto.especialidad,
        codigoRegistro: { codigo: dto.codigoRegistro ?? '' },
      },
    },
  } as unknown as ConcursoCeetps
}

export interface DocumentosDisponibles {
  /** PDF de la solicitud de alta (solo ampliación, y solo si tiene expediente). */
  solicitud: boolean
  gestion: boolean
  autorizacion: boolean
}

export function documentosDisponibles(
  fila: Pick<GestionConcursoFila, 'tipo' | 'expediente' | 'tieneAutorizacion'>,
): DocumentosDisponibles {
  if (fila.tipo === 'ampliacion') {
    return { solicitud: !!fila.expediente, gestion: false, autorizacion: false }
  }
  // Alta por baja, retención y cobertura no necesitan autorización previa: el documento de
  // Autorización se descarga siempre (la fecha de autorización sale vacía si todavía no hay).
  return { solicitud: false, gestion: true, autorizacion: true }
}
