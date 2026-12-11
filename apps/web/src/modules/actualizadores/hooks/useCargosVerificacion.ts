import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'

export type EstadoCargos = 'procesando' | 'completado' | 'error'

export type CategoriaCargos =
  | 'pers_solo_excel'
  | 'pers_solo_sistema'
  | 'id_otro_cargo'
  | 'estado_grave'
  | 'ret_sin_sistema'
  | 'cargo_solo_excel'
  | 'cargo_solo_sistema'
  | 'dif_efector'
  | 'dif_carrera'
  | 'dif_puesto'
  | 'dif_revista'
  | 'dif_estado'
  | 'concurso_dif_cargo'

export const LABEL_CATEGORIA_CARGOS: Record<CategoriaCargos, string> = {
  pers_solo_excel: 'Personas solo en el Excel',
  pers_solo_sistema: 'Personas solo en el sistema',
  id_otro_cargo: 'Mismo ID SIAL Rol en otro cargo',
  estado_grave: 'Estado grave distinto',
  ret_sin_sistema: 'Retención sin respaldo en el sistema',
  cargo_solo_excel: 'Cargos solo en el Excel',
  cargo_solo_sistema: 'Cargos solo en el sistema',
  dif_efector: 'Diferencia de efector',
  dif_carrera: 'Diferencia de carrera',
  dif_puesto: 'Diferencia de puesto',
  dif_revista: 'Diferencia de revista',
  dif_estado: 'Diferencia de estado',
  concurso_dif_cargo: 'Concurso en otro cargo que la Traza',
}

export const CATEGORIAS_GRAVES: CategoriaCargos[] = [
  'pers_solo_excel',
  'pers_solo_sistema',
  'id_otro_cargo',
  'estado_grave',
  'ret_sin_sistema',
]
export const CATEGORIAS_NO_GRAVES: CategoriaCargos[] = [
  'cargo_solo_excel',
  'cargo_solo_sistema',
  'dif_estado',
  'dif_efector',
  'dif_carrera',
  'dif_puesto',
  'dif_revista',
  'concurso_dif_cargo',
]
export const GRAVES = new Set<CategoriaCargos>(CATEGORIAS_GRAVES)

export interface ResumenLado {
  total: number
  vigentes: number
  enValidacion: number
  noVigente: number
  estadoVacante: number
  otroEstado: number
  ocupados: number
  vacantes: number
  sinSituacion: number
  vigentesOcupados: number
  vigentesVacantes: number
}

export interface InformeCargos {
  excel: { filasCargos: number; filasRetenciones: number; filasSinIdSialRol: number }
  sistema: { cargos: number; actividadesAbiertas: number }
  totales: { excel: ResumenLado; sistema: ResumenLado }
  estados: { excel: Record<string, number>; sistema: Record<string, number> }
  situaciones: { excel: Record<string, number>; sistema: Record<string, number> }
  vacantes: {
    excel: number
    excelPorBloque: Record<string, number>
    excelSinConcurso: number
    sistema: number
    sistemaSinConcurso: number
  }
  personas: {
    excel: number
    sistema: number
    enAmbos: number
    soloExcel: number
    soloSistema: number
    revistaExcel: Record<string, number>
    revistaSistema: Record<string, number>
  }
  desgloses: {
    sigla: Record<string, { excel: ResumenLado; sistema: ResumenLado }>
    acronimo: Record<string, { excel: ResumenLado; sistema: ResumenLado }>
    carrera: Record<string, { excel: ResumenLado; sistema: ResumenLado }>
  }
  categorias: Record<string, { cantidad: number; grave: boolean; etiqueta: string }>
  graves: number
  totalDiferencias: number
  avisos: string[]
  /** Diferencias solo de código (no se listan como ítems). */
  soloCodigo?: { otroCodigoMismaNomenclatura: number; ocupadoEnOtroCodigo: number; reemplazosVacantes: number; vacantesEnConcurso: number }
  concursos?: { abiertos: number; enTraza: number }
}

export interface ArchivoCargos {
  filename: string
  filas: number
}

export interface SesionCargosResumen {
  id: string
  estado: EstadoCargos
  errorMsg: string | null
  createdAt: string
  finalizadoAt: string | null
  archivos: ArchivoCargos[]
}

export interface SesionCargos extends SesionCargosResumen {
  informe: InformeCargos | null
  usuarioId: string | null
}

export interface LadoPayload {
  estado?: string
  situacion?: string
  efector?: string
  codigoRegistro?: string
  idSialRol?: string
  bloque?: string
  tipoOrigen?: string
  revista?: string | null
  raw?: string | null
  puesto?: string | null
}

export interface PayloadCargos {
  sigla?: string
  acronimo?: string
  idSialRol?: string
  cuil?: string
  nombre?: string
  codigoExcel?: string
  codigoSistema?: string
  codigosExcel?: string[]
  revista?: string
  puesto?: string
  excel?: LadoPayload
  sistema?: LadoPayload
  codigoAnterior?: string
  posibleRenombre?: boolean
}

export interface ItemCargos {
  id: string
  categoria: CategoriaCargos
  clave: string | null
  motivo: string | null
  filaOrigen: number | null
  payload: PayloadCargos | null
  grave: boolean
}

export interface FiltrosItemsCargos {
  categoria?: CategoriaCargos
  sigla?: string
  acronimo?: string
  q?: string
}

const BASE = '/api/v1/actualizadores/cargos'
export const ITEMS_POR_PAGINA_CARGOS = 100

function limpiar<T extends object>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) if (v !== undefined && v !== '') out[k] = v
  return out as Partial<T>
}

export function useSubirCargos() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (archivo: File) => {
      const formData = new FormData()
      formData.append('archivo', archivo)
      const res = await apiClient.post<{ sesionId: string }>(`${BASE}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      return res.data
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['actualizadores-cargos'] }),
  })
}

export function useSesionesCargos(params?: { limit?: number }) {
  return useQuery({
    queryKey: ['actualizadores-cargos', 'sesiones', params],
    queryFn: async () => {
      const res = await apiClient.get<{ total: number; sesiones: SesionCargosResumen[] }>(`${BASE}/sesiones`, { params })
      return res.data
    },
    refetchInterval: (query) =>
      query.state.data?.sesiones.some((s) => s.estado === 'procesando') ? 3000 : false,
  })
}

export function useSesionCargos(sesionId: string | undefined) {
  return useQuery({
    queryKey: ['actualizadores-cargos', 'sesion', sesionId],
    enabled: !!sesionId,
    queryFn: async () => {
      const res = await apiClient.get<SesionCargos>(`${BASE}/sesiones/${sesionId}`)
      return res.data
    },
    refetchInterval: (query) => (query.state.data?.estado === 'procesando' ? 3000 : false),
  })
}

export function useItemsCargos(
  sesionId: string | undefined,
  params: FiltrosItemsCargos & { offset: number },
  habilitado: boolean,
) {
  return useQuery({
    queryKey: ['actualizadores-cargos', 'items', sesionId, params],
    enabled: !!sesionId && habilitado && !!params.categoria,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const res = await apiClient.get<{ total: number; items: ItemCargos[] }>(`${BASE}/sesiones/${sesionId}/items`, {
        params: { ...limpiar(params), limit: ITEMS_POR_PAGINA_CARGOS },
      })
      return res.data
    },
  })
}

export function useDescartarCargos() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (sesionId: string) => {
      await apiClient.delete(`${BASE}/sesiones/${sesionId}`)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['actualizadores-cargos'] }),
  })
}

/** Baja el CSV con el cliente autenticado (la API requiere token, no sirve window.open). */
export async function descargarCsvCargos(sesionId: string, filtros: Omit<FiltrosItemsCargos, 'q'>) {
  const res = await apiClient.get<Blob>(`${BASE}/sesiones/${sesionId}/export`, {
    params: limpiar(filtros),
    responseType: 'blob',
  })
  const url = URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `cargos-${filtros.categoria ?? 'todas'}-${sesionId.slice(0, 8)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
