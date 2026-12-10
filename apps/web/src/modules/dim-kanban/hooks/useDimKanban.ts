import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'

// ─── Tipos ───────────────────────────────────────────────────────────────────

// Solo concursos en curso (los finalizados y suspendidos no se gestionan en el kanban).
export type ColEstado = 'no_iniciado' | 'autorizado' | 'activo'

export const LABEL_COL: Record<ColEstado, string> = {
  no_iniciado: 'No iniciado',
  autorizado:  'Autorizado',
  activo:      'Activo',
}

export const COLOR_COL: Record<ColEstado, string> = {
  no_iniciado: 'bg-gray-50 border-gray-200',
  autorizado:  'bg-amber-50 border-amber-200',
  activo:      'bg-blue-50 border-blue-200',
}

export const COLOR_BADGE: Record<string, string> = {
  verde:   'bg-green-100 text-green-700',
  naranja: 'bg-orange-100 text-orange-700',
  rojo:    'bg-red-100 text-red-700',
}

export interface KanbanTarjeta {
  id:                string
  tipo:              string
  estado:            string
  motivoOrigen:      string
  efector:           string
  efectorNombre:     string | null
  codigoRegistro:    string
  literalPuesto:     string
  especialidad:      string | null
  codigoCargo:       string | null
  fechaInicio:       string | null
  subEstado:         string | null
  eeBaja:            string | null
  expediente:        string | null
  etiquetas:         { id: string; nombre: string; color: string | null }[]
  diasSinMovimiento: number
  colorBadge:        'verde' | 'naranja' | 'rojo'
  /** Fase en el kanban de cada usuario: designado = ya tiene el CUIL de quien lo va a ocupar. */
  fase:              FaseConcurso
  designadoCuil:     string | null
  designadoNombre:   string | null
}

export interface KanbanSupervisor {
  id:        string
  nombre:    string | null
  apellido:  string | null
  username:  string
  rolSlug:   string
  efectores: string[]
  tarjetas:  Record<ColEstado, KanbanTarjeta[]>
}

export interface KanbanSgrasvData {
  columnas:     ColEstado[]
  sinAsignar:   Record<ColEstado, KanbanTarjeta[]>
  supervisores: KanbanSupervisor[]
}

export interface KanbanPropioData {
  columnas: ColEstado[]
  tarjetas: Record<ColEstado, KanbanTarjeta[]>
  /** El usuario es de Supervisión de Concursos (rol hijo de SGRASV): ve su kanban en Tareas. */
  esSupervisor: boolean
  efectores: string[]
}

export interface MiEfector {
  usuarioId:  string
  efector:    string
  efectorRel: { nombre: string | null; tipo: string | null }
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

export function useKanbanDimSgrasv() {
  return useQuery({
    queryKey: ['dim-kanban-sgrasv'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: KanbanSgrasvData }>('/api/v1/dim-kanban/kanban-sgrasv')
      return res.data.data
    },
  })
}

export function useKanbanDimPropio() {
  return useQuery({
    queryKey: ['dim-kanban-propio'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: KanbanPropioData }>('/api/v1/dim-kanban/kanban-propio')
      return res.data.data
    },
  })
}

export function useMisEfectoresDim() {
  return useQuery({
    queryKey: ['dim-mis-efectores'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: MiEfector[] }>('/api/v1/dim-kanban/mis-efectores')
      return res.data.data
    },
  })
}

export function useAsignarDimConcurso() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ dimConcursoId, usuarioId }: { dimConcursoId: string; usuarioId: string | null }) => {
      await apiClient.post('/api/v1/dim-kanban/asignar', { dimConcursoId, usuarioId })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dim-kanban-sgrasv'] })
      qc.invalidateQueries({ queryKey: ['dim-kanban-propio'] })
    },
  })
}

export function useCrearTareaDim() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: { dimConcursoId: string; usuarioDestinatarioId: string; mensaje: string }) => {
      const res = await apiClient.post('/api/v1/dim-kanban/tareas', body)
      return res.data.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tareas'] }),
  })
}

export function useAsignarEfectorDim() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ usuarioId, efector }: { usuarioId: string; efector: string }) => {
      await apiClient.post('/api/v1/dim-kanban/efectores', { usuarioId, efector })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dim-kanban-sgrasv'] }),
  })
}

export function useQuitarEfectorDim() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ usuarioId, efector }: { usuarioId: string; efector: string }) => {
      await apiClient.delete('/api/v1/dim-kanban/efectores', { data: { usuarioId, efector } })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dim-kanban-sgrasv'] }),
  })
}

export type FaseConcurso = 'no_iniciado' | 'caratulado' | 'designado'
export const FASES: FaseConcurso[] = ['no_iniciado', 'caratulado', 'designado']
export const LABEL_FASE: Record<FaseConcurso, string> = {
  no_iniciado: 'No iniciado',
  caratulado:  'Caratulado',
  designado:   'Designado',
}
