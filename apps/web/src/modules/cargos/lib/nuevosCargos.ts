// Paso 4 — helpers de la pestaña "Nuevos cargos" (concursos de cargo nuevo sin
// iniciar). Tipos espejo de GET /api/v1/cargos/nuevos (nuevos-cargos.service.ts).

export type TipoConcursoNuevo = 'cph' | 'ceetps'

export interface NuevoCargoItem {
  concursoId: string
  /** id del concurso en dim_concurso. */
  detalleId: string
  tipo: TipoConcursoNuevo
  expediente: string | null
  hospital: { id: string; sigla: string } | null
  puesto: string | null
  especialidad: string | null
  carrera: string | null
  cargo: { id: string; codigo: string | null; idSial: string | null }
  etiquetas: { id: string; nombre: string; color: string | null }[]
  fechaAlta: string
  /** Avance del concurso (dim_concurso): estado, etapa 1 a 5 y sub-estado. */
  estado: string
  etapa: number
  subEstado: string | null
  eeConcurso: string | null
}

export interface NuevoCargoGrupo {
  expediente: string | null
  cantidad: number
  fechaAlta: string
  items: NuevoCargoItem[]
}

export interface NuevoCargoSinConcurso {
  cargoId: string
  codigo: string | null
  idSial: string | null
  expediente: string | null
  hospital: { id: string; sigla: string } | null
  puesto: string | null
  especialidad: string | null
  carrera: string | null
  codigoRegistro: string | null
  motivo: 'sin_tipo' | 'sin_concurso'
  fechaAlta: string
}

export interface NuevosCargosResponse {
  data: NuevoCargoGrupo[]
  sinConcurso: NuevoCargoSinConcurso[]
  meta: { total: number; grupos: number; sinConcurso: number }
}

/**
 * Destino del botón "Caratular": abre el concurso existente en su Etapa 1
 * ("Apertura / Autorización"); no crea nada. CPH: el wizard abre en la primera
 * etapa activa (la 1 mientras no haya expediente). CEETPS: detalle del concurso.
 */
export function rutaCaratular(item: Pick<NuevoCargoItem, 'tipo' | 'detalleId'>): string {
  return `/concursos/${item.tipo}/${item.detalleId}/wizard`
}

const ETAPAS_NUEVO = ['Caratulación', 'Jurado y llamado', 'Inscripción y examen', 'IFACS / INSAL', 'Designación']
/** Texto del avance de un concurso: etapa y, si está en la 1, si ya tiene expediente. */
export function textoAvance(it: Pick<NuevoCargoItem, 'estado' | 'etapa' | 'eeConcurso'>): string {
  if (it.estado === 'suspendido') return 'Suspendido'
  if (it.estado === 'finalizado') return 'Finalizado'
  if (it.etapa <= 1) return it.eeConcurso ? 'Etapa 1 · caratulado' : 'Sin iniciar'
  return `Etapa ${it.etapa} · ${ETAPAS_NUEVO[it.etapa - 1] ?? ''}`
}
/** Cuántos concursos del grupo ya pasaron la etapa 1. */
export function avanceGrupo(items: Pick<NuevoCargoItem, 'etapa' | 'estado'>[]): { enCurso: number; total: number } {
  return { enCurso: items.filter((i) => i.etapa > 1 || i.estado === 'finalizado').length, total: items.length }
}

export const ETIQUETA_TIPO: Record<TipoConcursoNuevo, string> = { cph: 'CPH', ceetps: 'CEETPS' }

/** Leyenda de cada cargo nuevo que todavía no tiene concurso. */
export function textoSinConcurso(motivo: NuevoCargoSinConcurso['motivo']): string {
  return motivo === 'sin_tipo'
    ? 'Sin tipo de concurso definido'
    : 'Sin concurso (alta anterior a la creación automática)'
}
