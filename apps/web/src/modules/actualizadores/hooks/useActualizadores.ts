import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'

export type EstadoActualizador =
  | 'procesando'
  | 'pendiente_confirmacion'
  | 'confirmando'
  | 'completado'
  | 'error'

export type ArchivoOrigen = 'cph' | 'ceetps'

export type CategoriaItem =
  | 'nuevo'
  | 'modificado'
  | 'sin_cambios'
  | 'ambiguo'
  | 'no_actualizado'
  | 'solo_sistema'

export const LABEL_CATEGORIA: Record<CategoriaItem, string> = {
  nuevo: 'Nuevos',
  modificado: 'Modificados',
  sin_cambios: 'Sin cambios',
  ambiguo: 'Ambiguos',
  no_actualizado: 'No actualizados',
  solo_sistema: 'Solo en sistema',
}

export const LABEL_ARCHIVO: Record<ArchivoOrigen, string> = {
  cph: 'CPH',
  ceetps: 'CEETPS',
}

export const COLOR_ESTADO_ACT: Record<EstadoActualizador, string> = {
  procesando: 'bg-yellow-100 text-yellow-800',
  pendiente_confirmacion: 'bg-blue-100 text-blue-800',
  confirmando: 'bg-yellow-100 text-yellow-800',
  completado: 'bg-green-100 text-green-800',
  error: 'bg-red-100 text-red-800',
}

export interface ActualizadorArchivo {
  id: string
  origen: ArchivoOrigen
  filename: string
  filas: number
}

export interface ActualizadorSesion {
  id: string
  estado: EstadoActualizador
  errorMsg: string | null
  informe: Record<string, any> | null
  usuarioId: string | null
  createdAt: string
  finalizadoAt: string | null
  archivos: ActualizadorArchivo[]
  /** Solo en el detalle: conteo por archivo y categoría. */
  conteos?: Partial<Record<ArchivoOrigen, Partial<Record<CategoriaItem, number>>>>
}

export interface CambioCampo {
  campo: string
  anterior: unknown
  nuevo: unknown
}

export interface ActualizadorItem {
  id: string
  categoria: CategoriaItem
  clave: string | null
  concursoId: string | null
  filaOrigen: number | null
  motivo: string | null
  payload: Record<string, any> | null
  cambios: CambioCampo[] | null
  aplicar: boolean
  archivo?: { origen: ArchivoOrigen }
}

export interface ResultadoArchivo {
  ok: boolean
  altas?: number
  modificados?: number
  error?: string
}

export interface ResultadoConfirmar {
  estado: EstadoActualizador
  informe: Partial<Record<ArchivoOrigen, ResultadoArchivo>>
}

const BASE = '/api/v1/actualizadores'
export const ITEMS_POR_PAGINA = 500

export function useSesionesActualizador(params?: { limit?: number }) {
  return useQuery({
    queryKey: ['actualizadores', 'sesiones', params],
    queryFn: async () => {
      const res = await apiClient.get<{ data: ActualizadorSesion[]; total: number }>(`${BASE}/sesiones`, { params })
      return res.data
    },
    refetchInterval: (query) =>
      query.state.data?.data.some((s) => s.estado === 'procesando' || s.estado === 'confirmando') ? 3000 : false,
  })
}

export function useActualizadorSesion(sesionId: string | undefined) {
  return useQuery({
    queryKey: ['actualizadores', 'sesion', sesionId],
    enabled: !!sesionId,
    queryFn: async () => {
      const res = await apiClient.get<ActualizadorSesion>(`${BASE}/sesiones/${sesionId}`)
      return res.data
    },
    refetchInterval: (query) => {
      const estado = query.state.data?.estado
      return estado === 'procesando' || estado === 'confirmando' ? 3000 : false
    },
  })
}

// Los ítems se escriben durante el preview: se piden recién cuando la sesión terminó de procesar
// y se vuelven a pedir si cambia el estado (ej. tras confirmar).
export function useActualizadorItems(
  sesionId: string | undefined,
  params: { archivo: ArchivoOrigen; categoria: CategoriaItem; offset: number },
  habilitado: boolean,
  estado?: EstadoActualizador,
) {
  return useQuery({
    queryKey: ['actualizadores', 'items', sesionId, params, estado],
    enabled: !!sesionId && habilitado,
    queryFn: async () => {
      const res = await apiClient.get<{ data: ActualizadorItem[]; total: number }>(
        `${BASE}/sesiones/${sesionId}/items`,
        { params: { ...params, limit: ITEMS_POR_PAGINA } },
      )
      return res.data
    },
  })
}

export function useSubirConcursos() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ cph, ceetps }: { cph: File; ceetps: File }) => {
      const formData = new FormData()
      formData.append('cph', cph)
      formData.append('ceetps', ceetps)
      const res = await apiClient.post<{ sesionId: string }>(`${BASE}/concursos/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      return res.data
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['actualizadores'] }),
  })
}

export function useConfirmarActualizador() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (sesionId: string) => {
      const res = await apiClient.post<ResultadoConfirmar>(`${BASE}/sesiones/${sesionId}/confirmar`)
      return res.data
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['actualizadores'] }),
  })
}

export function useDescartarActualizador() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (sesionId: string) => {
      await apiClient.delete(`${BASE}/sesiones/${sesionId}`)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['actualizadores'] }),
  })
}
