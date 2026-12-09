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

export interface GestionDocumentosDto {
  concursoTipo: 'cph' | 'ceetps'
  motivoOrigen: string | null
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
  tieneAutorizacion: boolean
}

/** Origen que usa getCasoCph/getCasoCeetps para elegir el caso: solo cobertura de dotación lo necesita. */
function origenDeGestion(tipo: TipoGestion): string {
  return tipo === 'cobertura_dotacion' ? 'Cobertura Dotación' : ''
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
      origen: origenDeGestion(g.tipo),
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
  return {
    id: g.id,
    puestoSolicitado: dto.puestoSolicitado,
    expedienteConcurso: dto.eeConcurso,
    fechaAutorizacion: dto.fechaAutorizacion,
    cantidadCargos: dto.cantidadCargos ?? 1,
    apertura2x18: false,
    hospital: { sigla: dto.efector.sigla, nombre: dto.efector.nombre },
    concurso: {
      origen: origenDeGestion(g.tipo),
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
