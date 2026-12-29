// Tipos y constantes de la verificación de cargos (solo lectura): Excel MSGC vs sistema.
import { normClave } from '../../../dominio/actualizadores/normalizar.js'

export type Revista = 'activo' | 'retencion de cargo' | 'comision'

export interface FilaExcelCargo {
  codigo: string
  codigoRegistro: string | null
  carrera: string | null
  /** Sigla del efector del cargo (primera columna 'Sigla'). */
  sigla: string | null
  nombre: string | null
  tipo: string | null
  estado: string | null
  situacion: string | null
  literalPuesto: string | null
  cuil: string | null
  idSialRol: string | null
  revista: Revista | null
  acronimo: string | null
  bloque: string | null
  codigoAnterior: string | null
  apellidoNombre: string | null
  /** Fila Excel (1-based). */
  fila: number
}

export interface FilaRetencion {
  idSialRol: string
  codigo: string
  acronimo: string | null
  sigla: string | null
  puesto: string | null
  cuilTitular: string | null
}

export interface FilaSistemaCargo {
  codigo: string
  codigoRegistro: string | null
  /** dim_cargos.efector */
  sigla: string | null
  estado: string | null
  subEstado: string | null
  tipoOrigen: string | null
  cargoRetenidoCodigo: string | null
}

export interface ActividadSistema {
  idSialRol: string
  cuil: string | null
  codigo: string | null
  revista: Revista | null
  situacionRevistaRaw: string | null
}

/** Hoja 'Traza concursos': expediente del concurso y cargo que le asigna MSGC. */
export interface FilaTraza { expediente: string; codigo: string; destino: string | null; instancia: string | null; fila: number }
/** Concurso abierto del sistema (para cruzar con la Traza por expediente). */
export interface ConcursoSistema { id: string; codigo: string | null; eeConcurso: string | null; eeBaja: string | null; efector: string | null }
export interface PuestoSistema { literalPuesto: string | null; sigla: string | null }

export interface DatosSistema {
  cargos: FilaSistemaCargo[]
  /** Solo actividades abiertas (fecha_hasta IS NULL). */
  actividades: ActividadSistema[]
  puestos: Map<string, PuestoSistema>
  /** cuil -> apellido y nombre */
  nombres: Map<string, string>
  /** Vacantes de dim_cargos sin concurso activo (solo conteo). */
  vacantesSinConcurso: number
  /** Códigos de cargo con un concurso abierto. */
  cargosConConcurso?: Set<string>
  /** Concursos abiertos (para cruzar con la Traza). */
  concursos?: ConcursoSistema[]
}

/** Normaliza una situación de revista a las 3 que deben estar en ambos lados. */
export function normalizarRevista(v: unknown): Revista | null {
  const k = normClave(v)
  if (!k) return null
  if (k === 'activo') return 'activo'
  if (k.startsWith('retencion')) return 'retencion de cargo'
  if (k.startsWith('comision')) return 'comision'
  return null
}

/** Acrónimo del cargo: código sin el sufijo numérico (y -TTR). */
export function acronimoDeCodigo(codigo: string): string {
  return codigo.replace(/-\d+(-TTR)?$/, '')
}

export type CategoriaCargos =
  | 'pers_solo_excel' | 'pers_solo_sistema' | 'id_otro_cargo' | 'estado_grave' | 'ret_sin_sistema'
  | 'cargo_solo_excel' | 'cargo_solo_sistema' | 'dif_efector' | 'dif_carrera' | 'dif_puesto'
  | 'dif_revista' | 'dif_estado' | 'concurso_dif_cargo'

export const CATEGORIAS_CARGOS: CategoriaCargos[] = [
  'pers_solo_excel', 'pers_solo_sistema', 'id_otro_cargo', 'estado_grave', 'ret_sin_sistema',
  'cargo_solo_excel', 'cargo_solo_sistema', 'dif_efector', 'dif_carrera', 'dif_puesto', 'dif_revista', 'dif_estado',
  'concurso_dif_cargo',
]

export const GRAVES: Set<CategoriaCargos> = new Set([
  'pers_solo_excel', 'pers_solo_sistema', 'id_otro_cargo', 'estado_grave', 'ret_sin_sistema',
])

export const ETIQUETAS_CATEGORIA: Record<CategoriaCargos, string> = {
  pers_solo_excel: 'Persona (ID SIAL Rol) solo en el Excel',
  pers_solo_sistema: 'Persona (ID SIAL Rol) solo en el sistema',
  id_otro_cargo: 'Mismo ID SIAL Rol en otro cargo',
  estado_grave: 'Estado grave (Vigente/Ocupado vs No vigente/Vacante)',
  ret_sin_sistema: 'Retención del Excel sin retención en el sistema',
  cargo_solo_excel: 'Cargo solo en el Excel',
  cargo_solo_sistema: 'Cargo solo en el sistema',
  dif_efector: 'Distinto efector (sigla)',
  dif_carrera: 'Distinta carrera (código de registro)',
  dif_puesto: 'Distinto puesto del ID SIAL Rol',
  dif_revista: 'Distinta situación de revista',
  dif_estado: 'Distinto estado / situación',
  concurso_dif_cargo: 'Concurso en otro cargo que el de la Traza (por expediente)',
}

export interface ItemReporte {
  categoria: CategoriaCargos
  clave: string
  motivo: string
  filaOrigen?: number | null
  payload: Record<string, unknown>
}

export interface ResumenLado {
  total: number
  vigentes: number
  enValidacion: number
  noVigente: number
  /** Estado 'Vacante' (solo existe en el Excel). */
  estadoVacante: number
  otroEstado: number
  ocupados: number
  vacantes: number
  sinSituacion: number
  vigentesOcupados: number
  vigentesVacantes: number
}

export interface ResultadoComparacion {
  informe: Record<string, unknown>
  items: ItemReporte[]
}
