import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import type { GestionDocumentosDto, SeccionDocumento } from '@/modules/cargos/lib/gestionesConcurso'
import type { BodyEtapa1, CatalogosEtapa1, ConcursoDimDetalle, EvaluacionEtapa1, TipoDim } from '../lib/etapa1'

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
