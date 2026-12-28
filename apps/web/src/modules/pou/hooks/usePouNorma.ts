import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import type { CuerpoModificacion, FilaNormaVigente, SistemaFila } from '../lib/editorNorma'

export interface VersionNorma {
  id: string
  numero: number
  estado: 'en_autorizacion' | 'vigente' | 'reemplazada' | 'anulada'
  resolucion: string | null
  resolucionGedo: string | null
  anexoIf: string | null
  expediente: string | null
  fechaResolucion: string | null
  vigenteDesde: string | null
  observaciones: string | null
  createdAt: string
}

export interface NormaVigente {
  version: VersionNorma
  filas: FilaNormaVigente[]
  sinNorma: { clave: string; sigla: string; perfilPou: string; especialidadPou: string; sistema: SistemaFila }[]
  enProceso: { id: string; numero: number; expediente: string | null; createdAt: string } | null
}

export interface ResumenModificacion {
  cargosCreados: number
  cargosNoVigentes: number
  transferencias: number
  pasajesPof: number
  filasModificadas: number
  filasNuevas: number
  filasEliminadas: number
  filas: {
    clave: string; sigla: string; perfilPou: string; especialidadPou: string
    cargosNormaAntes: number; cargosNormaDespues: number; sistemaAntes: number; sistemaDespues: number; diferencia: number
  }[]
}

export function useNormaPouVigente() {
  return useQuery({
    queryKey: ['pou-norma', 'vigente'],
    queryFn: async () => (await apiClient.get<{ data: NormaVigente }>('/api/v1/pou-norma/vigente')).data.data,
  })
}

export function usePrevisualizarModificacionPou() {
  return useMutation({
    mutationFn: async (body: CuerpoModificacion) =>
      (await apiClient.post<{ data: ResumenModificacion }>('/api/v1/pou-norma/modificaciones/previsualizar', body)).data.data,
  })
}

export function useGuardarModificacionPou() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: CuerpoModificacion) =>
      (await apiClient.post<{ data: { version: VersionNorma; resumen: ResumenModificacion } }>('/api/v1/pou-norma/modificaciones', body)).data.data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['pou-norma'] }) },
  })
}

export function useAnularVersionPou() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => { await apiClient.post(`/api/v1/pou-norma/versiones/${id}/anular`) },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['pou-norma'] }) },
  })
}

export interface VersionNormaDetalle extends VersionNorma {
  filas: { sigla: string; grupo: string; nombreHospital: string; ordenHospital: number; perfil: string; especialidad: string; perfilPou: string; especialidadPou: string; dotacionDiaria: number; dotacionSemanal: number; orden: number }[]
  acciones: { id: string; tipo: string; codigoCargo: string | null; cantidad: number; siglaOrigen: string | null; siglaDestino: string | null; aplicadoAt: string | null; codigosCreados: string[] }[]
}

export async function obtenerVersionNormaPou(id: string): Promise<VersionNormaDetalle> {
  return (await apiClient.get<{ data: VersionNormaDetalle }>(`/api/v1/pou-norma/versiones/${id}`)).data.data
}

export interface VersionNormaListado extends VersionNorma { filas: number; acciones: number }

export function useVersionesNormaPou() {
  return useQuery({
    queryKey: ['pou-norma', 'versiones'],
    queryFn: async () => (await apiClient.get<{ data: VersionNormaListado[] }>('/api/v1/pou-norma/versiones')).data.data,
  })
}

export interface ResultadoResolucion {
  version: { id: string; numero: number; estado: string; resolucion: string | null }
  cargosCreados: string[]
  cargosNoVigentes: string[]
  transferidos: { codigo: string; codigoFinal: string; conservaCodigo: boolean }[]
  solicitudesPof: number
  avisos: string[]
}

export function useCargarResolucionPou() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: { resolucion: string; fechaResolucion: string; resolucionGedo?: string; anexoIf?: string; vigenteDesde?: string } }) =>
      (await apiClient.post<{ data: ResultadoResolucion }>(`/api/v1/pou-norma/versiones/${id}/resolucion`, body)).data.data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pou-norma'] })
      qc.invalidateQueries({ queryKey: ['pou'] })
      qc.invalidateQueries({ queryKey: ['solicitudes-alta'] })
    },
  })
}
