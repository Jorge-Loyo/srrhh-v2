import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import type { CadenaRetencion } from '@srrhh/types'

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
