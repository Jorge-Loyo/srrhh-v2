import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'

export type TipoCarga = 'cargos_salud' | 'bajas_salud' | 'arbol' | 'ocupacion_pou' | 'pou_decreto'
export type EstadoCarga = 'procesando' | 'pendiente_confirmacion' | 'completado' | 'error'

export interface CargaSesion {
  id: string
  tipo: TipoCarga
  estado: EstadoCarga
  fechaArchivo: string | null
  errorMsg: string | null
  informe: Record<string, unknown> | null
  usuarioId: string | null
  username: string | null
  createdAt: string
  finalizadoAt: string | null
  archivos: { id: string; filename: string; filas: number }[]
}

export const LABEL_TIPO: Record<TipoCarga, string> = {
  cargos_salud:  'Cargos Salud',
  bajas_salud:   'Bajas Salud',
  arbol:         'Árbol Organigrama',
  ocupacion_pou: 'Ocupación POU',
  pou_decreto:   'POU Decreto',
}

export const ICONO_TIPO: Record<TipoCarga, string> = {
  cargos_salud:  '👥',
  bajas_salud:   '📤',
  arbol:         '🌳',
  ocupacion_pou: '📊',
  pou_decreto:   '📜',
}

export const COLOR_ESTADO: Record<EstadoCarga, string> = {
  procesando:             'bg-yellow-100 text-yellow-800',
  pendiente_confirmacion: 'bg-blue-100 text-blue-800',
  completado:             'bg-green-100 text-green-800',
  error:                  'bg-red-100 text-red-800',
}

// Tablas afectadas por cada tipo de carga
export const TABLAS_POR_TIPO: Record<TipoCarga, string[]> = {
  cargos_salud:  ['dim_puestos', 'dim_personas', 'dim_actividad_hechos'],
  bajas_salud:   ['dim_puestos', 'dim_personas', 'dim_actividad_hechos'],
  arbol:         ['organigramas'],
  ocupacion_pou: ['pou'],
  pou_decreto:   [],
}

// Detecta el tipo de un archivo por su nombre (mismo patrón que el backend)
const PATRONES_TIPO: Array<{ patron: RegExp; tipo: TipoCarga }> = [
  { patron: /cargos[_\s-]*salud/i,  tipo: 'cargos_salud' },
  { patron: /bajas[_\s-]*salud/i,   tipo: 'bajas_salud' },
  { patron: /arbol[_\s-]*salud/i,   tipo: 'arbol' },
  { patron: /ocupacion[_\s-]*pou/i, tipo: 'ocupacion_pou' },
  { patron: /pou[_\s-]*decreto/i,   tipo: 'pou_decreto' },
  { patron: /decreto[_\s-]*315/i,   tipo: 'pou_decreto' },
  { patron: /historico.*pou/i,       tipo: 'pou_decreto' },
]

export function detectarTipoPorFilename(filename: string): TipoCarga | null {
  for (const { patron, tipo } of PATRONES_TIPO) {
    if (patron.test(filename)) return tipo
  }
  return null
}

export interface CargaDiff {
  id: string
  tablaAfectada: string
  tipoDiff: 'nuevo' | 'modificado' | 'eliminado'
  clave: string
  campo: string | null
  valorAnterior: string | null
  valorNuevo: string | null
  /** Archivo de la sesión que generó el diff; null en cargas anteriores a la columna de origen. */
  archivoCargaId: string | null
}

export interface ResolucionesConfirmar {
  modificados?: Record<string, 'nuevo' | 'actual'>
  eliminados?: Record<string, 'eliminar' | 'mantener'>
}

export function useCargaSesiones(
  params?: { tipo?: TipoCarga; estado?: EstadoCarga; limit?: number },
  opciones?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: ['carga-semanal', 'sesiones', params],
    enabled: opciones?.enabled ?? true,
    queryFn: async () => {
      const res = await apiClient.get<{ data: CargaSesion[]; total: number }>(
        '/api/v1/carga-semanal/sesiones',
        { params },
      )
      return res.data
    },
    refetchInterval: (query) => {
      const data = query.state.data
      if (data?.data.some((s) => s.estado === 'procesando')) return 3000
      return false
    },
  })
}

const DIFFS_POR_PAGINA = 500

// Los diffs se escriben durante el preview: mientras la sesión está `procesando` la lista está
// incompleta, así que solo se piden cuando ya terminó (y se vuelven a pedir si cambia el estado).
export function useCargaDiffs(sesionId: string | null, estado?: EstadoCarga) {
  return useQuery({
    queryKey: ['carga-semanal', 'diffs', sesionId, estado],
    enabled: !!sesionId && !!estado && estado !== 'procesando',
    queryFn: async () => {
      // El backend limita `limit` a 500 (más da 400): se pagina y se juntan todas las páginas.
      const url = `/api/v1/carga-semanal/sesiones/${sesionId}/diffs`
      const pedir = (offset: number) =>
        apiClient
          .get<{ data: CargaDiff[]; total: number }>(url, { params: { limit: DIFFS_POR_PAGINA, offset } })
          .then((r) => r.data)

      const primera = await pedir(0)
      const offsets: number[] = []
      for (let o = DIFFS_POR_PAGINA; o < primera.total; o += DIFFS_POR_PAGINA) offsets.push(o)
      const resto = await Promise.all(offsets.map(pedir))

      // El orden del backend no es único (varias filas por clave): se descartan repetidos entre páginas.
      const porId = new Map<string, CargaDiff>()
      for (const d of [primera, ...resto].flatMap((p) => p.data)) porId.set(d.id, d)

      return { data: [...porId.values()], total: primera.total }
    },
  })
}

export function useCargaSesion(sesionId: string | null) {
  return useQuery({
    queryKey: ['carga-semanal', 'sesion', sesionId],
    enabled: !!sesionId,
    refetchInterval: (query) => {
      const estado = query.state.data?.data?.estado
      return estado === 'procesando' ? 2000 : false
    },
    queryFn: async () => {
      const res = await apiClient.get<{ data: CargaSesion }>(
        `/api/v1/carga-semanal/sesiones/${sesionId}`,
      )
      return res.data
    },
  })
}

export function useConfirmarCarga() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      sesionId,
      resoluciones,
    }: {
      sesionId: string
      resoluciones: ResolucionesConfirmar
    }) => {
      const res = await apiClient.post<{ data: { sesionId: string; mensaje: string } }>(
        `/api/v1/carga-semanal/sesiones/${sesionId}/confirmar`,
        { resoluciones },
      )
      return res.data
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['carga-semanal'] }),
  })
}

export function useDescartarCarga() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (sesionId: string) => {
      await apiClient.delete(`/api/v1/carga-semanal/sesiones/${sesionId}`)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['carga-semanal'] }),
  })
}

export function useSubirCargaSemanal() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (files: File[]) => {
      const formData = new FormData()
      for (const file of files) formData.append('file', file)
      const res = await apiClient.post<{ data: { sesionId: string; tipos: string[]; archivos: string[]; estado: string } }>(
        '/api/v1/carga-semanal/upload',
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      )
      return res.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['carga-semanal'] })
    },
  })
}

/** ¿La sesión incluye un archivo que genera padrón (Cargos o Bajas)? */
export function generaPadron(sesion: Pick<CargaSesion, 'tipo' | 'archivos'>): boolean {
  const tipos = [sesion.tipo, ...sesion.archivos.map((a) => detectarTipoPorFilename(a.filename))]
  return tipos.some((t) => t === 'cargos_salud' || t === 'bajas_salud')
}

/** Descarga el Excel del padrón procesado de una sesión confirmada. */
export function useExportarPadronSesion() {
  return useMutation({
    mutationFn: async (sesionId: string) => {
      try {
        const res = await apiClient.get(`/api/v1/carga-semanal/sesiones/${sesionId}/exportar`, {
          responseType: 'blob',
        })
        const nombre = /filename="([^"]+)"/.exec(String(res.headers['content-disposition'] ?? ''))?.[1]
        const url = URL.createObjectURL(res.data)
        const a = document.createElement('a')
        a.href = url
        a.download = nombre ?? `padron_${sesionId.slice(0, 8)}.xlsx`
        a.click()
        URL.revokeObjectURL(url)
      } catch (err) {
        // Con responseType 'blob' el cuerpo del error también llega como Blob:
        // se lee para mostrar el mensaje del backend.
        const data = (err as { response?: { data?: unknown } })?.response?.data
        if (data instanceof Blob) {
          const msg = (JSON.parse(await data.text()) as { error?: { message?: string } })?.error?.message
          throw new Error(msg ?? 'No se pudo descargar el Excel')
        }
        throw err
      }
    },
  })
}
