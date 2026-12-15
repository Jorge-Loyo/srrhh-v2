import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import type {
  EstadoGestion,
  GestionDocumentosDto,
  SeccionDocumento,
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
  /** CUIL, expediente o código de cargo. */
  search?: string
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
// Versión editada del PDF de validación / autorización de una gestión (se guarda sobre su concurso).
export async function guardarDocumentoGestion(id: string, documento: 'validacion' | 'autorizacion', contenido: SeccionDocumento): Promise<void> {
  await apiClient.put(`/api/v1/dim-gestiones-concurso/${id}/documentos/${documento}`, { contenido })
}
export async function borrarDocumentoGestion(id: string, documento: 'validacion' | 'autorizacion'): Promise<void> {
  await apiClient.delete(`/api/v1/dim-gestiones-concurso/${id}/documentos/${documento}`)
}
