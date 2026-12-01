import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'

// G-J1 — transferencias declaradas (backend: /api/v1/transferencias, tabla dim_transferencias_declaradas).
export type TransferenciaEstado = 'declarada' | 'en_padron' | 'confirmada'

export interface TransferenciaDeclarada {
  id: string
  apellido: string
  nombre: string
  cuil: string
  siglaOrigen: string
  siglaDestino: string
  estado: TransferenciaEstado
  declaradaAt: string
  /** true cuando el CUIL ya apareció en el padrón semanal (estado en_padron o confirmada) */
  enPadron: boolean
  aparecioEnPadronAt: string | null
  aparecioSesionId: string | null
  idSialRolPadron: string | null
  /** carrera declarada (dim_carreras.codigo_registro); define el formato del código de cargo */
  codigoRegistro: string | null
  codigoCargo: string | null
  confirmadaAt: string | null
}

export interface DeclararTransferenciaRequest {
  apellido: string
  nombre: string
  cuil: string
  siglaOrigen: string
  siglaDestino: string
  codigoRegistro: string
}

const KEY = ['transferencias']

export function useTransferencias() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const res = await apiClient.get<{ data: TransferenciaDeclarada[] }>('/api/v1/transferencias')
      return res.data.data
    },
    refetchInterval: 60_000,
  })
}

export function useDeclararTransferencia() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: DeclararTransferenciaRequest) => {
      const res = await apiClient.post<{ data: TransferenciaDeclarada }>('/api/v1/transferencias', body)
      return res.data.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}

export function useConfirmarTransferencia() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.post<{ data: TransferenciaDeclarada }>(`/api/v1/transferencias/${id}/confirmar`)
      return res.data.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}

export function useEliminarTransferencia() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/api/v1/transferencias/${id}`)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}
