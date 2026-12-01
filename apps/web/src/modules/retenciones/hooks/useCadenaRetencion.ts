import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import type { CadenaRetencion, CandidatoRetencion, CargoRetenidoItem } from '@srrhh/types'

async function fetchCadenaRetencion(codigoCargo: string) {
  const res = await apiClient.get<{ data: CadenaRetencion }>(`/api/v1/retenciones/cadena/${codigoCargo}`)
  return res.data.data
}

export function useCadenaRetencion(codigoCargo: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['cadena-retencion', codigoCargo],
    queryFn: () => fetchCadenaRetencion(codigoCargo!),
    enabled: enabled && !!codigoCargo,
  })
}

async function fetchValidacionRetenciones() {
  const res = await apiClient.get<{ data: CandidatoRetencion[] }>('/api/v1/retenciones/validacion')
  return res.data.data
}

export function useValidacionRetenciones() {
  return useQuery({
    queryKey: ['validacion-retenciones'],
    queryFn: fetchValidacionRetenciones,
  })
}

async function fetchRetenidos() {
  const res = await apiClient.get<{ data: CargoRetenidoItem[] }>('/api/v1/retenciones/retenidos')
  return res.data.data
}

// Cargos ya retenidos (situacionRevista = 'Retencion de Cargo').
export function useRetenidos(enabled = true) {
  return useQuery({
    queryKey: ['retenciones-retenidos'],
    queryFn: fetchRetenidos,
    enabled,
  })
}
