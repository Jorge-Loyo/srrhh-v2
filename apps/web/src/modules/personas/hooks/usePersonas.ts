import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type {
  PersonaListItem,
  PersonaDetail,
  PersonaFilters,
  PaginatedResponse,
  Puesto,
  Hospital,
  Escalafon,
  CodigoRegistro,
  PuestoCatalogoEspecialidad,
} from '@srrhh/types'
import { apiClient } from '@/shared/lib/api-client'
import type { CatalogoFiltros } from '@/shared/components/filtros/FiltrosCatalogo'

// S3-1 + S3-3: listado paginado con full-text search + filtros.
export function usePersonas(filters: PersonaFilters) {
  return useQuery({
    queryKey: ['personas', filters],
    queryFn: async () => {
      const res = await apiClient.get<PaginatedResponse<PersonaListItem>>('/api/v1/personas', {
        params: filters,
      })
      return res.data
    },
    // La página anterior se sigue mostrando mientras llega la nueva — evita
    // el parpadeo a "cargando" en cada tecla de búsqueda o cambio de página.
    placeholderData: (prev) => prev,
  })
}

// Catálogos de los filtros de Personas, leídos de dim_* (GET /api/v1/personas/catalogos):
// efectores (id = sigla), escalafones (id = nombre), códigos de registro (id = código),
// puestos = dim_tipos_cargos (id numérico como string) con sus especialidades.
export interface PersonasCatalogos {
  hospitales: Pick<Hospital, 'id' | 'sigla' | 'nombre'>[]
  escalafones: Escalafon[]
  codigosRegistro: CodigoRegistro[]
  puestos: {
    id: string
    nombre: string
    escalafonId: string
    codigoRegistro: string
    especialidades: PuestoCatalogoEspecialidad[]
  }[]
}
export function usePersonasCatalogos() {
  return useQuery({
    queryKey: ['personas', 'catalogos'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PersonasCatalogos }>('/api/v1/personas/catalogos')
      return res.data.data
    },
    staleTime: 30 * 60 * 1000,
  })
}
// Catálogo ya filtrado por la cascada (puestos del escalafón / código de registro
// elegido y especialidades del puesto elegido), en la forma que pinta FiltrosCatalogoView.
export function useCatalogoFiltrosPersonas(sel: {
  escalafonId: string
  codigoRegistroId: string
  puestoCargoId: string
}): CatalogoFiltros {
  const { data } = usePersonasCatalogos()
  return useMemo(() => {
    const puestos = sel.escalafonId
      ? (data?.puestos ?? []).filter(
          (p) =>
            p.escalafonId === sel.escalafonId &&
            (!sel.codigoRegistroId || p.codigoRegistro === sel.codigoRegistroId),
        )
      : []
    return {
      hospitales: data?.hospitales ?? [],
      escalafones: data?.escalafones ?? [],
      codigosRegistro: data?.codigosRegistro ?? [],
      puestos,
      especialidades: sel.puestoCargoId
        ? ((data?.puestos ?? []).find((p) => p.id === sel.puestoCargoId)?.especialidades ?? [])
        : [],
    }
  }, [data, sel.escalafonId, sel.codigoRegistroId, sel.puestoCargoId])
}
// Filtro por puesto + especialidad en cascada (cada puesto trae sus propias
// especialidades reales, puede ser []). No cambia seguido, cache normal.
// Pedido de Jorge (2026-08-26): en cascada con el escalafón elegido — con
// escalafonId, el back filtra los puestos a los que realmente existen en
// ESE escalafón (sin escalafonId, trae todos como antes).
export function usePuestos(escalafonId?: string) {
  return useQuery({
    queryKey: ['puestos', escalafonId],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Puesto[] }>('/api/v1/puestos', {
        params: escalafonId ? { escalafonId } : undefined,
      })
      return res.data.data
    },
  })
}

// S3-2: detalle con ocupaciones.
// El id es el CUIL (11 dígitos, dim_personas).
export function usePersona(id: string | undefined) {
  return useQuery({
    queryKey: ['personas', 'detail', id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PersonaDetail }>(`/api/v1/personas/${id}`)
      return res.data.data
    },
    enabled: !!id,
  })
}

export function usePersonaBajasSial(id: string | undefined) {
  return useQuery({
    queryKey: ['personas', 'bajas-sial', id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: {
        cargo: string; lit_puesto: string | null; escalafon: string | null
        cargo_desde: string | null; cargo_hasta: string | null; mot_baja: string | null
        doc_resp_baja: string | null; desc_rep: string | null; car_codigo: string | null
        codigo_cargo: string | null
      }[] }>(`/api/v1/personas/${id}/bajas-sial`)
      return res.data.data
    },
    enabled: !!id,
  })
}
