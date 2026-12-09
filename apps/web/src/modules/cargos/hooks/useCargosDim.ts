// Listado de /cargos sobre dim_cargos (GET /api/v1/cargos/dim, /dim/resumen, /dim/catalogos).
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import type { CatalogosEtapa1 } from '@/modules/concursos-dim/lib/etapa1'

export interface FiltrosCargosDim {
  page: number
  limit: number
  search?: string
  personaSearch?: string
  efector?: string
  codigoRegistro?: string
  puesto?: string
  especialidad?: string
  /** 'vigente' | 'validacion_vacante' | 'no_vigente' | 'todos'; vacío = Vigente + En validación. */
  estado?: string
  subEstado?: string
  modalidad?: string
}

export interface OcupanteCargoDim {
  idSialRol: string
  idSial: string | null
  vigente: boolean
  cuil: string | null
  apellidoNombre: string | null
  situacionRevista: string | null
}

export interface FilaCargoDim {
  codigoCargo: string
  efector: string | null
  codigoRegistro: string | null
  carrera: string | null
  puesto: string | null
  especialidad: string | null
  modalidad: string | null
  estado: string | null
  subEstado: string | null
  ocupante: OcupanteCargoDim | null
  docRespBaja: string | null
  /** Repartición del puesto del ocupante (o del último). */
  reparticion: { codigo: string | null; nombre: string } | null
}

export interface PaginaCargosDim {
  rows: FilaCargoDim[]
  total: number
  page: number
  limit: number
  pages: number
}

export interface ResumenCargosDim {
  total: number
  porEstado: { estado: string | null; subEstado: string | null; cantidad: number }[]
}

function limpiar(f: object): Record<string, string | number> {
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== '')) as Record<string, string | number>
}

export function useCargosDim(f: FiltrosCargosDim) {
  return useQuery({
    queryKey: ['cargos-dim', f],
    queryFn: async () => (await apiClient.get<PaginaCargosDim>('/api/v1/cargos/dim', { params: limpiar(f) })).data,
    placeholderData: keepPreviousData,
  })
}

export function useResumenCargosDim(f: { efector?: string; codigoRegistro?: string }) {
  return useQuery({
    queryKey: ['cargos-dim-resumen', f],
    queryFn: async () => (await apiClient.get<{ data: ResumenCargosDim }>('/api/v1/cargos/dim/resumen', { params: limpiar(f) })).data.data,
  })
}

export interface DetalleCargoDim {
  codigoCargo: string
  estado: string | null
  subEstado: string | null
  modalidad: string | null
  efector: { sigla: string; nombre: string | null } | null
  codigoRegistro: string | null
  carrera: string | null
  puesto: string | null
  especialidad: string | null
  reparticion: { codigo: string | null; nombre: string } | null
  cargoBaseCodigo: string | null
  cargoRetenidoCodigo: string | null
  periodoDesde: string | null
  periodoHasta: string | null
  ocupantes: {
    idSialRol: string; cuil: string | null; apellidoNombre: string | null; situacionRevista: string | null
    desde: string | null; hasta: string | null; docAlta: string | null; docBaja: string | null; motivoBaja: string | null
  }[]
  concursos: { id: string; tipo: 'cph' | 'ceetps'; estado: string; etapa: number | null; eeConcurso: string | null; motivoOrigen: string; createdAt: string }[]
}

export function useDetalleCargoDim(codigo: string | null) {
  return useQuery({
    queryKey: ['cargo-dim', codigo],
    queryFn: async () => (await apiClient.get<{ data: DetalleCargoDim }>(`/api/v1/cargos/dim/${encodeURIComponent(codigo!)}`)).data.data,
    enabled: !!codigo,
  })
}

/** Descarga el Excel de /cargos con todos los cargos del filtro actual (sin paginar). */
export async function descargarExcelCargosDim(f: Omit<FiltrosCargosDim, 'page' | 'limit'>): Promise<void> {
  const res = await apiClient.get<Blob>('/api/v1/cargos/dim/export', { params: limpiar(f), responseType: 'blob' })
  const url = URL.createObjectURL(res.data)
  const a = document.createElement('a')
  a.href = url
  a.download = `cargos_${new Date().toISOString().slice(0, 10)}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function useCatalogosCargosDim() {
  return useQuery({
    queryKey: ['cargos-dim-catalogos'],
    queryFn: async () => (await apiClient.get<{ data: CatalogosEtapa1 }>('/api/v1/cargos/dim/catalogos')).data.data,
    staleTime: 10 * 60 * 1000,
  })
}
