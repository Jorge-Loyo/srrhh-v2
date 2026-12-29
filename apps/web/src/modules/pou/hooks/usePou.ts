import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'

export interface PouRow {
  id: string
  sigla: string
  descripcionSigla: string | null
  perfil: string
  especialidad: string
  dotacionDiaria: number | null
  dotacionSem: number | null
  dotacionTotal: number | null
  activos: number | null
  tecnicos: number | null
  vacantes: number | null
}

// Siglas con datos POU cargados (no el catálogo completo de hospitales — solo
// los que efectivamente tienen filas en la tabla `pou`).
export function useHospitalesPou() {
  return useQuery({
    queryKey: ['pou', 'hospitales'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: string[] }>('/api/v1/pou/hospitales')
      return res.data.data
    },
  })
}

export function usePouPorSigla(sigla: string | null) {
  return useQuery({
    queryKey: ['pou', 'detalle', sigla],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PouRow[] }>('/api/v1/pou', { params: { sigla } })
      return res.data.data
    },
    enabled: !!sigla,
  })
}

export function usePouComparar(siglas: string[]) {
  return useQuery({
    queryKey: ['pou', 'comparar', siglas],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PouRow[] }>('/api/v1/pou/comparar', { params: { siglas: siglas.join(',') } })
      return res.data.data
    },
    enabled: siglas.length >= 2,
  })
}

export interface TriangulacionRow {
  sigla: string
  codigo: string
  estadoCargo: string
  subEstado: string | null
  unificadorPuesto: string | null
  agrupador: string | null
  especialidadLegacy: string | null
  fechaVacante: string | null
  tieneConcurso: boolean
  tipoConcurso: string | null
  pouPerfil: string | null
  pouEspecialidad: string | null
  dotacionTotal: number | null
  pouActivos: number | null
  pouVacantes: number | null
  estadoPou: 'CON POU' | 'SIN POU' | 'SUPLENTE' | 'SIN CLASIFICAR'
}

export interface ComparacionPouRow {
  sigla: string
  perfil: string
  especialidad: string
  /** Norma vigente (resolución): diaria × 7 + semanal. */
  pouDotacion: number
  /** Norma semanal (Hacienda, informativa): activos y vacantes declarados. */
  pouActivos: number
  pouVacantes: number
  semanalDotacion: number | null
  semanalDiaria: number | null
  semanalSemanal: number | null
  sistemaTotal: number
  sistemaOcupado: number
  sistemaRetenido: number
  sistemaVacante: number
  sistemaConcurso: number
  sistemaValidacion: number
  diferencia: number
  enNorma: boolean
  pouDiaria: number | null
  pouSemanal: number | null
  /** Ocupados por día del POU (padrón), lunes a domingo. */
  ocupadosPorDia: number[]
  ocupadosSinDia: number
}

export interface ComparacionDetalleCargo {
  codigo: string
  estado: string
  subEstado: string | null
  especialidadLegacy: string | null
  ocupanteNombre: string | null
  ocupanteCuil: string | null
  ocupanteIdSial: string | null
  dia: string | null
  escritorio: string | null
  pouDesde: string | null
  situacionRevista: string | null
  retieneParaPuesto: string | null
  retieneParaRep: string | null
  retieneParaDia: string | null
}

export function useDetalleCargosComparacion(params: { sigla: string; perfil: string; especialidad: string } | null) {
  return useQuery({
    queryKey: ['pou', 'comparacion', 'detalle', params],
    queryFn: async () => {
      const res = await apiClient.get<{ data: ComparacionDetalleCargo[] }>('/api/v1/pou/comparacion/detalle', { params: params! })
      return res.data.data
    },
    enabled: !!params,
  })
}

export function useComparacionPou(siglas?: string[]) {
  return useQuery({
    queryKey: ['pou', 'comparacion', siglas ?? 'todas'],
    queryFn: async () => {
      const params = siglas && siglas.length > 0 ? { siglas: siglas.join(',') } : undefined
      const res = await apiClient.get<{ data: ComparacionPouRow[] }>('/api/v1/pou/comparacion', { params })
      return res.data.data
    },
  })
}

export function useTriangulacion(sigla?: string) {
  return useQuery({
    queryKey: ['pou', 'triangulacion', sigla ?? 'todos'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: TriangulacionRow[] }>('/api/v1/pou/triangulacion', {
        params: sigla ? { sigla } : undefined,
      })
      return res.data.data
    },
  })
}

export interface PouCarga {
  id: string
  archivo: string
  filas: number
  usuarioId: string | null
  username: string | null
  createdAt: string
}

export function usePouCargas() {
  return useQuery({
    queryKey: ['pou', 'cargas'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PouCarga[] }>('/api/v1/pou/cargas')
      return res.data.data
    },
  })
}

// Módulo de carga (solo admin) — reemplaza toda la tabla `pou` desde un Excel.
export function useSubirPou() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData()
      formData.append('file', file)
      const res = await apiClient.post<{ data: { filas: number } }>('/api/v1/pou/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      return res.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pou'] })
    },
  })
}
