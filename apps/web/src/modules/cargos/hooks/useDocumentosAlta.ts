import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import type { ContenidoDocAlta, ItemDoc, SolicitudDoc } from '../lib/documentoAltaCargos'

export interface DocumentoAlta {
  id: string
  expediente: string
  numero: number
  items: ItemDoc[]
  contenido: ContenidoDocAlta | null
  updatedAt: string
}

export interface DocumentosExpediente {
  expediente: string
  solicitudes: SolicitudDoc[]
  documentos: DocumentoAlta[]
}

const clave = (expediente: string) => ['solicitudes-alta', 'documentos', expediente]

export function useDocumentosExpediente(expediente: string) {
  return useQuery({
    queryKey: clave(expediente),
    queryFn: async () => (await apiClient.get<{ data: DocumentosExpediente }>('/api/v1/solicitudes-alta/grupo/documentos', { params: { expediente } })).data.data,
  })
}

export function useCrearDocumentoAlta(expediente: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (items: ItemDoc[]) =>
      (await apiClient.post<{ data: DocumentoAlta }>('/api/v1/solicitudes-alta/grupo/documentos', { expediente, items })).data.data,
    onSuccess: () => qc.invalidateQueries({ queryKey: clave(expediente) }),
  })
}

export function useActualizarDocumentoAlta(expediente: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...body }: { id: string; items?: ItemDoc[]; contenido?: ContenidoDocAlta | null }) =>
      (await apiClient.put<{ data: DocumentoAlta }>(`/api/v1/solicitudes-alta/grupo/documentos/${id}`, body)).data.data,
    onSuccess: () => qc.invalidateQueries({ queryKey: clave(expediente) }),
  })
}

export function useBorrarDocumentoAlta(expediente: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => { await apiClient.delete(`/api/v1/solicitudes-alta/grupo/documentos/${id}`) },
    onSuccess: () => qc.invalidateQueries({ queryKey: clave(expediente) }),
  })
}
