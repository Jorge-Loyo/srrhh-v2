import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import type { GestionDocumentosDto, SeccionDocumento } from '@/modules/cargos/lib/gestionesConcurso'
import type { BodyEtapa1, CatalogosEtapa1, ConcursoDimDetalle, EvaluacionEtapa1, TipoDim } from '../lib/etapa1'
import type { BodyGenerarSorteo, JuradoVigenteDim, OmDisponiblesRespuesta, SorteoJuradoDim } from '../lib/etapas2a5'

const base = (tipo: TipoDim) => `/api/v1/dim-concursos-${tipo}`

export function useConcursoDim(tipo: TipoDim, id: string | undefined) {
  return useQuery({
    queryKey: ['concurso-dim', tipo, id],
    enabled: !!id,
    queryFn: async () => (await apiClient.get<{ data: ConcursoDimDetalle }>(`${base(tipo)}/${id}`)).data.data,
  })
}

export function useCatalogosEtapa1(tipo: TipoDim) {
  return useQuery({
    queryKey: ['concurso-dim', 'catalogos', tipo],
    staleTime: 30 * 60_000,
    queryFn: async () => (await apiClient.get<{ data: CatalogosEtapa1 }>(`${base(tipo)}/catalogos`)).data.data,
  })
}

export function useEvaluarEtapa1(tipo: TipoDim, id: string) {
  return useMutation({
    mutationFn: async (body: BodyEtapa1) =>
      (await apiClient.post<{ data: EvaluacionEtapa1 }>(`${base(tipo)}/${id}/etapa1/evaluar`, body)).data.data,
  })
}

export interface ResultadoGuardadoEtapa1 {
  aplicado: boolean
  autorizacionId: string | null
  paso: 'sgrasv' | 'director' | null
  autorizacion: EvaluacionEtapa1['autorizacion']
}

export function useGuardarEtapa1(tipo: TipoDim, id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: BodyEtapa1) =>
      (await apiClient.put<{ data: ResultadoGuardadoEtapa1 }>(`${base(tipo)}/${id}/etapa1`, body)).data.data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['concurso-dim', tipo, id] })
      qc.invalidateQueries({ queryKey: ['autorizaciones'] })
    },
  })
}

export async function obtenerDocumentosConcurso(tipo: TipoDim, id: string): Promise<GestionDocumentosDto> {
  return (await apiClient.get<{ data: GestionDocumentosDto }>(`${base(tipo)}/${id}/documentos`)).data.data
}

/** Mensaje legible de un error de axios del back ({ error: { message } } o { message }). */
export function mensajeDeError(e: unknown, porDefecto = 'No se pudo completar la operación.'): string {
  const d = (e as { response?: { data?: { error?: { message?: string }; message?: string } } })?.response?.data
  return d?.error?.message ?? d?.message ?? porDefecto
}
// Versión editada del PDF de validación / autorización del concurso.
export async function guardarDocumentoConcurso(tipo: TipoDim, id: string, documento: 'validacion' | 'autorizacion', contenido: SeccionDocumento): Promise<void> {
  await apiClient.put(`${base(tipo)}/${id}/documentos/${documento}`, { contenido })
}
export async function borrarDocumentoConcurso(tipo: TipoDim, id: string, documento: 'validacion' | 'autorizacion'): Promise<void> {
  await apiClient.delete(`${base(tipo)}/${id}/documentos/${documento}`)
}
export interface ResultadoSuspension {
  id: string
  estado: 'finalizado'
  codigoCargo: string | null
  cargoNoVigente: boolean
  cargoOcupado: boolean
}
/** Suspender concurso: lo finaliza y pasa su cargo a No vigente (si el cargo no tiene ocupante). */
export function useSuspenderConcurso(tipo: TipoDim, id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (motivo: string) =>
      (await apiClient.post<{ data: ResultadoSuspension }>(`${base(tipo)}/${id}/suspender-y-cerrar`, { motivo })).data.data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['concurso-dim', tipo, id] })
      qc.invalidateQueries({ queryKey: ['concursos'] })
    },
  })
}

// ── Etapas 2 a 5 (CPH) ───────────────────────────────────────────────────────
// Todas las mutaciones invalidan el detalle del concurso (['concurso-dim', tipo, id]) y, con él, jurado / OM / inscriptos.
function useInvalidarConcurso(tipo: TipoDim, id: string) {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: ['concurso-dim', tipo, id] })
    qc.invalidateQueries({ queryKey: ['concursos'] })
  }
}

/** PATCH /:id de la fila hija (tipo de gestión, fecha de autorización, disposición, etc.). */
export function usePatchConcursoDim(tipo: TipoDim, id: string) {
  const invalidar = useInvalidarConcurso(tipo, id)
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => (await apiClient.patch<{ data: Record<string, unknown> }>(`${base(tipo)}/${id}`, body)).data.data,
    onSuccess: invalidar,
  })
}

/** Último sorteo de jurado del concurso (null si todavía no hay). */
export function useJuradoDim(tipo: TipoDim, id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['concurso-dim', tipo, id, 'jurado'],
    enabled: !!id && enabled,
    queryFn: async () => (await apiClient.get<{ data: SorteoJuradoDim | null }>(`${base(tipo)}/${id}/jurado`)).data.data,
  })
}

export function useGenerarSorteoDim(tipo: TipoDim, id: string) {
  const invalidar = useInvalidarConcurso(tipo, id)
  return useMutation({
    mutationFn: async (body: BodyGenerarSorteo) => (await apiClient.post<{ data: SorteoJuradoDim }>(`${base(tipo)}/${id}/generar-sorteo`, body)).data.data,
    onSuccess: invalidar,
  })
}

export function useConfirmarSorteoDim(tipo: TipoDim, id: string) {
  const invalidar = useInvalidarConcurso(tipo, id)
  return useMutation({
    mutationFn: async () => (await apiClient.post<{ data: SorteoJuradoDim }>(`${base(tipo)}/${id}/jurado/confirmar`, {})).data.data,
    onSuccess: invalidar,
  })
}

export function useRevertirSorteoDim(tipo: TipoDim, id: string) {
  const invalidar = useInvalidarConcurso(tipo, id)
  return useMutation({
    mutationFn: async () => (await apiClient.post<{ data: SorteoJuradoDim }>(`${base(tipo)}/${id}/jurado/revertir`, {})).data.data,
    onSuccess: invalidar,
  })
}

export function useCancelarSorteoDim(tipo: TipoDim, id: string) {
  const invalidar = useInvalidarConcurso(tipo, id)
  return useMutation({
    mutationFn: async () => (await apiClient.delete<{ data: { ok: true } }>(`${base(tipo)}/${id}/jurado`)).data.data,
    onSuccess: invalidar,
  })
}

export function useReutilizarJuradoDim(tipo: TipoDim, id: string) {
  const invalidar = useInvalidarConcurso(tipo, id)
  return useMutation({
    mutationFn: async (sorteoOrigenId: string) =>
      (await apiClient.post<{ data: SorteoJuradoDim }>(`${base(tipo)}/${id}/jurado/reutilizar`, { sorteoOrigenId })).data.data,
    onSuccess: invalidar,
  })
}

/** Actas de jurado confirmadas (con `vigente`) para reutilizar. */
export function useJuradosVigentesDim(tipo: TipoDim, enabled = true) {
  return useQuery({
    queryKey: ['concurso-dim', 'jurados-vigentes', tipo],
    enabled,
    staleTime: 60_000,
    queryFn: async () => (await apiClient.get<{ data: JuradoVigenteDim[] }>(`${base(tipo)}/jurados-vigentes`)).data.data,
  })
}

/** Órdenes de mérito vigentes desde las que se puede designar saltando las etapas 2 y 3. */
export function useOmDisponiblesDim(tipo: TipoDim, id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['concurso-dim', tipo, id, 'om-disponibles'],
    enabled: !!id && enabled,
    queryFn: async () => (await apiClient.get<{ data: OmDisponiblesRespuesta }>(`${base(tipo)}/${id}/om-disponibles`)).data.data,
  })
}

export function useDesignarDesdeOmDim(tipo: TipoDim, id: string) {
  const invalidar = useInvalidarConcurso(tipo, id)
  return useMutation({
    mutationFn: async (body: { integranteId: string; motivo?: string }) =>
      (await apiClient.post<{ data: unknown }>(`${base(tipo)}/${id}/om/designar`, body)).data.data,
    onSuccess: invalidar,
  })
}
