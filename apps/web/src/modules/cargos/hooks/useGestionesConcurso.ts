import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import type {
  EstadoGestion,
  GestionDocumentosDto,
  GestionesConcursoPage,
  TipoGestion,
} from '../lib/gestionesConcurso'

export interface GestionesConcursoFilters {
  page?: number
  limit?: number
  efector?: string
  codigoRegistro?: string
  estado?: EstadoGestion
  tipo?: TipoGestion
}

// Historial de documentos de inicio de concursos gestionados desde el sistema.
export function useGestionesConcurso(filters: GestionesConcursoFilters) {
  return useQuery({
    queryKey: ['dim-gestiones-concurso', filters],
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const res = await apiClient.get<GestionesConcursoPage>('/api/v1/dim-gestiones-concurso', { params: filters })
      return res.data
    },
  })
}

// Datos dim para armar el PDF de gestión/autorización de una gestión (no ampliación).
export async function obtenerDocumentos(id: string): Promise<GestionDocumentosDto> {
  const res = await apiClient.get<{ data: GestionDocumentosDto }>(`/api/v1/dim-gestiones-concurso/${id}/documentos`)
  return res.data.data
}

// PDF de la solicitud de alta (ampliación): lo arma el backend.
export async function descargarPdfSolicitud(id: string): Promise<void> {
  const res = await apiClient.get(`/api/v1/dim-gestiones-concurso/${id}/documento-solicitud`, {
    responseType: 'blob',
  })
  const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `solicitud_${id}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
