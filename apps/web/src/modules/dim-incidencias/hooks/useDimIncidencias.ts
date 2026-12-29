import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'

// ─── Tipos ───────────────────────────────────────────────────────────────────

export type TipoIncidencia = 'baja_gestionable' | 'puesto_nuevo_gestionable'
export type EstadoIncidencia = 'pendiente' | 'resuelta' | 'descartada'
export type TipoConcursoDim = 'cph' | 'ceetps'

export interface DimIncidencia {
  id: string
  tipo: TipoIncidencia
  estado: EstadoIncidencia
  sesionId: string
  idSialRol: string | null
  codigoRegistro: string
  efector: string
  literalPuesto: string
  especialidad: string | null
  cuil: string | null
  codigoCargo: string | null
  concursoId: string | null
  resolucion: string | null
  createdAt: string
  updatedAt: string
  efectorRel: { nombre: string | null }
  sesion: { fechaArchivo: string | null }
  concurso: { id: string; tipo: TipoConcursoDim; estado: string } | null
}

export interface DimIncidenciasResponse {
  rows: DimIncidencia[]
  total: number
  page: number
  limit: number
  pages: number
}

export interface DimIncidenciasFilters {
  page: number
  limit: number
  tipo?: TipoIncidencia
  estado?: EstadoIncidencia
  efector?: string
  codigoRegistro?: string
}

export interface DimConcursoCph {
  id: string
  concursoId: string
  fechaBaja: string | null
  ifAutorizacion: string | null
  fechaAutorizacion: string | null
  tipoGestion: string | null
  subEstado: string | null
  suspendido?: boolean
  designadoRefCuil?: string | null
  designadoRefNombre?: string | null
  /** El backend todavía no los envía: se leen solo si llegan (link al wizard legacy). */
  subEstado3?: string | null
  concursoCphLegacyId?: string | null
}

export interface DimConcursoCeetps {
  id: string
  concursoId: string
  fechaBaja: string | null
  expedienteConcurso: string | null
  fechaCaratulacion: string | null
  ifAutorizacion: string | null
  fechaAutorizacion: string | null
  tipoGestion: string | null
  subEstado: string | null
  suspendido?: boolean
}

export interface DimConcurso {
  id: string
  tipo: TipoConcursoDim
  motivoOrigen: string
  efector: string
  codigoRegistro: string
  literalPuesto: string
  especialidad: string | null
  codigoCargo: string | null
  estado: string
  /** dim_concurso.etapa: la fija el Actualizador (1 o 2; CEETPS puede traer 3..5). */
  etapa?: number | null
  eeBaja: string | null
  eeCreacion?: string | null
  docRespaldatoria?: string | null
  eeConcurso: string | null
  fechaEeConcurso: string | null
  fechaInicio: string | null
  observaciones: string | null
  sesionId: string | null
  createdAt: string
  updatedAt: string
  efectorRel: { nombre: string | null }
  carreraRel: { litCodReg: string | null } | null
  cph: DimConcursoCph | null
  ceetps: DimConcursoCeetps | null
  incidencia: { id: string; tipo: TipoIncidencia } | null
  etiquetas: { etiquetaId: string; concursoId: string; etiqueta: { id: string; nombre: string; color: string | null } }[]
}

export interface DimConcursosResponse {
  rows: DimConcurso[]
  total: number
  page: number
  limit: number
  pages: number
}

export interface DimConcursosFilters {
  page: number
  limit: number
  tipo?: TipoConcursoDim
  estado?: string
  efector?: string
  codigoRegistro?: string
}

// ─── Labels ──────────────────────────────────────────────────────────────────

export const LABEL_TIPO_INCIDENCIA: Record<TipoIncidencia, string> = {
  baja_gestionable:         'Baja gestionable',
  puesto_nuevo_gestionable: 'Puesto nuevo gestionable',
}

export const LABEL_ESTADO_INCIDENCIA: Record<EstadoIncidencia, string> = {
  pendiente:  'Pendiente',
  resuelta:   'Resuelta',
  descartada: 'Descartada',
}

export const COLOR_ESTADO_INCIDENCIA: Record<EstadoIncidencia, string> = {
  pendiente:  'bg-yellow-100 text-yellow-800',
  resuelta:   'bg-green-100 text-green-800',
  descartada: 'bg-gray-100 text-gray-500',
}

export const LABEL_TIPO_CONCURSO: Record<TipoConcursoDim, string> = {
  cph:    'CPH',
  ceetps: 'CEETPS',
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

export function useDimIncidencias(filters: DimIncidenciasFilters) {
  return useQuery({
    queryKey: ['dim-incidencias', filters],
    queryFn: async () => {
      const params: Record<string, string | number> = {
        page:  filters.page,
        limit: filters.limit,
      }
      if (filters.tipo)           params.tipo           = filters.tipo
      if (filters.estado)         params.estado         = filters.estado
      if (filters.efector)        params.efector        = filters.efector
      if (filters.codigoRegistro) params.codigoRegistro = filters.codigoRegistro

      const res = await apiClient.get<DimIncidenciasResponse>('/api/v1/dim-incidencias', { params })
      return res.data
    },
    placeholderData: (prev) => prev,
  })
}

export function useIniciarConcurso() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, observaciones }: { id: string; observaciones?: string }) => {
      const res = await apiClient.post<{ data: DimConcurso }>(
        `/api/v1/dim-incidencias/${id}/iniciar-concurso`,
        { observaciones },
      )
      return res.data.data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dim-incidencias'] })
      qc.invalidateQueries({ queryKey: ['dim-concursos'] })
    },
  })
}

export function useDescartarIncidencia() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, motivo }: { id: string; motivo?: string }) => {
      const res = await apiClient.post<{ data: DimIncidencia }>(
        `/api/v1/dim-incidencias/${id}/descartar`,
        { motivo },
      )
      return res.data.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dim-incidencias'] }),
  })
}

export interface DimIncidenciaContexto {
  inc: DimIncidencia
  puesto: {
    idSialRol: string
    literalPuesto: string | null
    especialidad: string | null
    codigoRegistro: string
    codRep: string | null
    descRep: string | null
    jcat: string | null
    docRespaldAlta: string | null
    hospitalSigla: string | null
    situacionRevista: string | null
    puestoDesde: string | null
    puestoHasta: string | null
    motivoBaja: string | null
    docRespBaja: string | null
    bajasExist: string | null
    padronExist: string | null
  } | null
  persona: {
    cuil: string
    idSial: string | null
    apellidoNombre: string | null
    sexo: string | null
    fechaNacimiento: string | null
    especialidad: string | null
    antiguedadDesde: string | null
    telefono: string | null
    mailPersonal: string | null
    mailLaboral: string | null
    domicilio: string | null
    localidad: string | null
    saludPrimerCargo: string | null
    activo: boolean
  } | null
  actividad: {
    id: number
    idSialRol: string
    cuil: string | null
    situacionRevista: string | null
    fechaDesde: string
    fechaHasta: string | null
    esActual: boolean | null
    codigoCargo: string | null
  }[]
  arbol: {
    sigla: string | null
    descRep: string | null
    tipo: string | null
    universoTotalizador: string | null
    regimenEmpleo: string | null
    pathNombres: string | null
    lvl: number | null
  } | null
  pou: {
    sigla: string
    perfil: string | null
    especialidad: string | null
    dotacionTotal: number | null
    activos: number | null
    vacantes: number | null
  } | null
  cargo: {
    codigoCargo: string
    codigoRegistro: string
    efector: string | null
    estado: string
    subEstado: string | null
    literalPuestoLegacy: string | null
    especialidadLegacy: string | null
  } | null
  diffs: {
    id: string
    tablaAfectada: string
    tipoDiff: string
    clave: string
    campo: string | null
    valorAnterior: string | null
    valorNuevo: string | null
  }[]
}

export function useDimIncidenciaContexto(id: string | null) {
  return useQuery({
    queryKey: ['dim-incidencia-contexto', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await apiClient.get<{ data: DimIncidenciaContexto }>(
        `/api/v1/dim-incidencias/${id}/contexto`,
      )
      return res.data.data
    },
  })
}

export function useDimConcursos(filters: DimConcursosFilters) {
  return useQuery({
    queryKey: ['dim-concursos', filters],
    queryFn: async () => {
      const params: Record<string, string | number> = {
        page:  filters.page,
        limit: filters.limit,
      }
      if (filters.tipo)           params.tipo           = filters.tipo
      if (filters.estado)         params.estado         = filters.estado
      if (filters.efector)        params.efector        = filters.efector
      if (filters.codigoRegistro) params.codigoRegistro = filters.codigoRegistro

      const res = await apiClient.get<DimConcursosResponse>('/api/v1/dim-incidencias/concursos', { params })
      return res.data
    },
    placeholderData: (prev) => prev,
  })
}

export function useDimConcursoDetalle(id: string | null) {
  return useQuery({
    queryKey: ['dim-concurso-detalle', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await apiClient.get<{ data: DimConcurso }>(`/api/v1/dim-incidencias/concursos/${id}`)
      return res.data.data
    },
  })
}

// ─── Análisis del padrón (I-J3 / I-J4 / I-J5) ────────────────────────────────

export interface FiltrosAnalisis {
  page: number
  limit: number
  efector?: string
  codigoRegistro?: string
  buscar?: string
}

export interface SesionesComparadas {
  actual: { id: string; fechaArchivo: string | null; finalizadoAt: string | null }
  anterior: { id: string; fechaArchivo: string | null; finalizadoAt: string | null }
}

export interface PuestoResumen {
  idSialRol: string
  literalPuesto: string | null
  especialidad: string | null
  codigoRegistro: string | null
  hospitalSigla: string | null
  situacionRevista: string | null
  puestoDesde: string | null
  puestoHasta: string | null
  bloqDesde: string | null
  blMotivo: string | null
}

export interface PaginaAnalisis<T> {
  rows: T[]
  total: number
  page: number
  limit: number
  pages: number
  /** Con menos de 2 cargas completadas el backend devuelve un array en vez del par actual/anterior. */
  sesiones?: SesionesComparadas | unknown[]
}

export interface FilaDesaparicion {
  idSialRol: string
  cuil: string | null
  apellidoNombre: string | null
  codigoRegistro: string | null
  litCodReg: string | null
  puesto: PuestoResumen | null
}

export interface CambioCampo {
  campo: 'situacionRevista' | 'codigoRegistro' | 'litCodReg' | 'codRep' | 'literalPuesto' | 'especialidad'
  anterior: string | null
  nuevo: string | null
}

export interface FilaCamposCambiados {
  idSialRol: string
  cambios: CambioCampo[]
  puesto: PuestoResumen | null
}

export interface FilaBloqueado extends PuestoResumen {
  litCodReg: string | null
  efectorNombre: string | null
  codRep: string | null
  descRep: string | null
  jcat: string | null
  docRespaldAlta: string | null
  /** Días desde el bloqueo hasta el corte del padrón. */
  dias: number | null
  cuil: string | null
  apellidoNombre: string | null
  codigoCargo: string | null
}
export interface PaginaBloqueados extends PaginaAnalisis<FilaBloqueado> {
  motivos: { motivo: string; n: number }[]
}

function useAnalisis<T>(ruta: string, filtros: FiltrosAnalisis) {
  return useQuery({
    queryKey: ['dim-incidencias', 'analisis', ruta, filtros],
    queryFn: async () => {
      const params: Record<string, string | number> = { page: filtros.page, limit: filtros.limit }
      if (filtros.efector) params.efector = filtros.efector
      if (filtros.codigoRegistro) params.codigoRegistro = filtros.codigoRegistro
      if (filtros.buscar) params.buscar = filtros.buscar
      const res = await apiClient.get<{ data: PaginaAnalisis<T> }>(`/api/v1/dim-incidencias/analisis/${ruta}`, { params })
      return res.data.data
    },
  })
}

export const useDesaparicionSinBaja = (f: FiltrosAnalisis) => useAnalisis<FilaDesaparicion>('desaparicion-sin-baja', f)
export const useCamposCambiados     = (f: FiltrosAnalisis) => useAnalisis<FilaCamposCambiados>('campos-cambiados', f)
export function useBloqueados(f: FiltrosAnalisis & { motivo?: string }) {
  return useQuery({
    queryKey: ['dim-incidencias', 'analisis', 'bloqueados', f],
    queryFn: async () => {
      const params: Record<string, string | number> = { page: f.page, limit: f.limit }
      if (f.efector) params.efector = f.efector
      if (f.codigoRegistro) params.codigoRegistro = f.codigoRegistro
      if (f.buscar) params.buscar = f.buscar
      if (f.motivo) params.motivo = f.motivo
      const res = await apiClient.get<{ data: PaginaBloqueados }>('/api/v1/dim-incidencias/analisis/bloqueados', { params })
      return res.data.data
    },
  })
}

/** Puesto del último padrón de Cargos Salud sin cargo en dim_cargos. */
export type MotivoSinCargo = 'sin_actividad' | 'sin_codigo' | 'codigo_inexistente' | 'cargo_no_vigente'
export interface FilaPuestoSinCargo {
  idSialRol: string
  literalPuesto: string | null
  especialidad: string | null
  codigoRegistro: string | null
  litCodReg: string | null
  efector: string | null
  efectorNombre: string | null
  situacionRevista: string | null
  puestoDesde: string | null
  docRespaldAlta: string | null
  cuil: string | null
  apellidoNombre: string | null
  codigoCargo: string | null
  actividadDesde: string | null
  motivo: MotivoSinCargo
  /** Concursos a los que posiblemente fue designada la persona (hasta 3, el más probable primero). */
  sugerencias?: SugerenciaConcurso[]
}
export interface SugerenciaConcurso {
  concursoId: string
  tipo: string
  etapa: number | null
  estado: string
  codigoCargo: string | null
  puesto: string | null
  especialidad: string | null
  efector: string
  /** Expediente del concurso y de la baja o ampliación que lo originó. */
  eeConcurso: string | null
  eeBaja: string | null
  motivos: ('resolucion' | 'designado' | 'perfil' | 'especialidad')[]
  puntaje: number
}
/** Asigna el puesto nuevo al cargo del concurso sugerido (finaliza el concurso). */
export async function asignarPuestoAConcurso(idSialRol: string, concursoId: string): Promise<{ codigoCargo: string }> {
  const res = await apiClient.post<{ data: { codigoCargo: string } }>(`/api/v1/dim-incidencias/analisis/puestos-sin-cargo/${encodeURIComponent(idSialRol)}/asignar`, { concursoId })
  return res.data.data
}
export const LABEL_MOTIVO_SIN_CARGO: Record<MotivoSinCargo, string> = {
  sin_codigo:         'Actividad sin código de cargo',
  sin_actividad:      'Sin actividad abierta',
  codigo_inexistente: 'Código que no existe en cargos',
  cargo_no_vigente: 'Su cargo está No vigente',
}
export const usePuestosSinCargo = (f: FiltrosAnalisis) => useAnalisis<FilaPuestoSinCargo>('puestos-sin-cargo', f)

export const LABEL_CAMPO_PADRON: Record<CambioCampo['campo'], string> = {
  situacionRevista: 'Situación de revista',
  codigoRegistro:   'Código de registro',
  litCodReg:        'Carrera',
  codRep:           'Repartición',
  literalPuesto:    'Puesto',
  especialidad:     'Especialidad',
}

// ─── B-17: Alta por Baja con concurso sobre dim_cargos / dim_concurso ────────
export interface CargoDim {
  codigoCargo: string
  efector: string | null
  codigoRegistro: string | null
  carrera: string | null
  puesto: string | null
  especialidad: string | null
  estado: string | null
  subEstado: string | null
  docRespBaja: string | null
  /** Ocupante actual o, si el cargo quedó sin ocupante, el último período (vigente=false). */
  ocupante: {
    idSialRol: string
    idSial: string | null
    vigente: boolean
    cuil: string | null
    apellidoNombre: string | null
    situacionRevista: string | null
  } | null
  /** Cargo de reemplazo de una retención (R-… o …-TTR), con su ocupante actual si lo tiene. */
  reemplazo?: { codigoCargo: string; subEstado: string | null; ocupante: string | null } | null
  /** Solo front: elegido en Cobertura (carrera 23) para crearle un suplente de guardia SG. */
  suplenteDeGuardia?: boolean
}

export interface BuscarCargosDimParams {
  limit?: number
  efector?: string
  codigoRegistro?: string
  estado?: string
  codigoCargo?: string
  search?: string
  personaSearch?: string
  puesto?: string
  especialidad?: string
  situacionRevista?: string
  soloVacantes?: boolean
  /** Alta por baja: sin jefaturas no concursables (ENF-J/TEC-J/SGAII-J/EG-J); en su lugar, su cargo base. EG de ejecución solo del Anexo II. */
  paraConcurso?: boolean
  /** Cobertura con carrera 23: cargos de guardia CPH-G sin suplente SG. */
  paraSuplenteGuardia?: boolean
}

export async function buscarCargosDim(params: BuscarCargosDimParams): Promise<CargoDim[]> {
  const res = await apiClient.get<{ rows: CargoDim[] }>('/api/v1/dim-incidencias/cargos', {
    params: { ...params, soloVacantes: params.soloVacantes ? 'true' : undefined, paraConcurso: params.paraConcurso ? 'true' : undefined, paraSuplenteGuardia: params.paraSuplenteGuardia ? 'true' : undefined },
  })
  return res.data.rows
}

export interface AltaPorBajaBody {
  codigoCargo: string
  motivoConcurso: 'alta_por_baja' | 'cobertura_dotacion' | 'nuevo_cargo' | 'retencion_de_cargo'
  fechaBaja: string
  eeBaja?: string
  docRespaldatoria?: string
  fechaPaseParalelo?: string
  partida?: string
  cargaHoraria?: number
  tipoBaja?: string
  motivo?: string
  observaciones?: string
  periodoDesde?: string
  periodoHasta?: string
  /** Cobertura con carrera 23: codigoCargo es el CPH-G y se crea su suplente SG. */
  crearSuplenteGuardia?: boolean
}

export async function guardarBorradorDim(body: Omit<AltaPorBajaBody, 'fechaBaja'> & { fechaBaja?: string }, id?: string): Promise<{ id: string }> {
  const params = id ? `?id=${id}` : ''
  const res = await apiClient.put<{ data: { id: string } }>(`/api/v1/dim-incidencias/alta-por-baja/borrador${params}`, body)
  return res.data.data
}

export async function crearAltaPorBajaDim(body: AltaPorBajaBody): Promise<{ id: string; tipo: 'cph' | 'ceetps' }> {
  const res = await apiClient.post<{ data: { id: string; tipo: 'cph' | 'ceetps' } }>('/api/v1/dim-incidencias/alta-por-baja', body)
  return res.data.data
}

// ─── Bajas sin concurso ─────────────────────────────────────────────────────
export type SubtipoBajas = 'con_cargo' | 'sin_cargo'
export interface FilaBajaSinConcurso {
  id: string
  idSialRol: string | null
  codigoRegistro: string
  efector: string
  efectorNombre: string | null
  literalPuesto: string
  especialidad: string | null
  cuil: string | null
  apellidoNombre: string | null
  codigoCargo: string | null
  estadoCargo: string | null
  subEstadoCargo: string | null
  fechaBaja: string | null
  docRespBaja: string | null
  motivoBaja: string | null
}
export interface PaginaBajas {
  rows: FilaBajaSinConcurso[]
  total: number
  page: number
  limit: number
  pages: number
  conteos: { conCargo: number; sinCargo: number }
}
export function useBajasSinConcurso(f: FiltrosAnalisis & { subtipo: SubtipoBajas; desde?: string }) {
  return useQuery({
    queryKey: ['dim-incidencias', 'analisis', 'bajas-sin-concurso', f],
    queryFn: async () => {
      const params: Record<string, string | number> = { page: f.page, limit: f.limit, subtipo: f.subtipo }
      if (f.desde) params.desde = f.desde
      if (f.efector) params.efector = f.efector
      if (f.codigoRegistro) params.codigoRegistro = f.codigoRegistro
      if (f.buscar) params.buscar = f.buscar
      const res = await apiClient.get<{ data: PaginaBajas }>('/api/v1/dim-incidencias/analisis/bajas-sin-concurso', { params })
      return res.data.data
    },
  })
}
export function useBajasANoVigente() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await apiClient.post<{ data: { aplicadas: number; cargos: string[]; omitidas: string[] } }>(
        '/api/v1/dim-incidencias/bajas/no-vigente', { ids },
      )
      return res.data.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dim-incidencias'] }),
  })
}
export interface PreviewCargoBaja {
  prefijo: string | null; codigoRegistro: string; literalPuesto: string | null; especialidad: string | null; efector: string | null
  opcionesEspecialidad: { id: number; nombre: string }[]; especialidadId: number | null; requiereEspecialidad: boolean
}
export function usePreviewCargoBaja(id: string | null) {
  return useQuery({
    queryKey: ['dim-incidencias', 'bajas', 'preview-cargo', id],
    enabled: !!id,
    queryFn: async () => (await apiClient.get<{ data: PreviewCargoBaja }>(`/api/v1/dim-incidencias/bajas/${id}/crear-cargo`)).data.data,
  })
}
export function useCrearCargoBaja() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, especialidadId }: { id: string; especialidadId?: number | null }) =>
      (await apiClient.post<{ data: { codigoCargo: string } }>(`/api/v1/dim-incidencias/bajas/${id}/crear-cargo`, { especialidadId: especialidadId ?? null })).data.data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dim-incidencias'] }),
  })
}

// ─── Retenciones: titular → destino y suplentes ─────────────────────────────
export type EstadoRetencion = 'todas' | 'con_suplente' | 'sin_suplente' | 'sin_destino'
export interface PersonaRetencion {
  idSialRol: string
  cuil: string | null
  apellidoNombre: string | null
  codigoCargo: string | null
  literalPuesto: string | null
  especialidad: string | null
  efector: string | null
  situacionRevista: string | null
  desde: string | null
}
export interface FilaRetencion {
  idSialRol: string
  cuil: string | null
  apellidoNombre: string | null
  codigoCargo: string | null
  literalPuesto: string | null
  especialidad: string | null
  codigoRegistro: string | null
  efector: string | null
  efectorNombre: string | null
  desde: string | null
  puestoHasta: string | null
  docRetencion: string | null
  reemplazo: string | null
  reemplazoTipo: string | null
  reemplazoEstado: string | null
  suplentes: PersonaRetencion[]
  destinos: PersonaRetencion[]
}
export interface PaginaRetenciones {
  rows: FilaRetencion[]
  total: number
  page: number
  limit: number
  pages: number
  conteos: { todas: number; conSuplente: number; sinSuplente: number; sinDestino: number }
}
export function useRetenciones(f: FiltrosAnalisis & { estado: EstadoRetencion }) {
  return useQuery({
    queryKey: ['dim-incidencias', 'analisis', 'retenciones', f],
    queryFn: async () => {
      const params: Record<string, string | number> = { page: f.page, limit: f.limit, estado: f.estado }
      if (f.efector) params.efector = f.efector
      if (f.codigoRegistro) params.codigoRegistro = f.codigoRegistro
      if (f.buscar) params.buscar = f.buscar
      const res = await apiClient.get<{ data: PaginaRetenciones }>('/api/v1/dim-incidencias/analisis/retenciones', { params })
      return res.data.data
    },
  })
}

// ─── Vencimientos de conducción y estructura + alertas por rol ──────────────
export type TipoVencimiento = 'conduccion' | 'estructura'
export type RangoVencimiento = 'vencidos' | '30' | '90' | '365' | 'todos'
export interface FilaVencimiento {
  idSialRol: string
  literalPuesto: string | null
  especialidad: string | null
  codigoRegistro: string | null
  efector: string | null
  efectorNombre: string | null
  descRep: string | null
  puestoDesde: string | null
  puestoHasta: string
  situacionRevista: string | null
  cuil: string | null
  apellidoNombre: string | null
  codigoCargo: string | null
  tipo: TipoVencimiento
  dias: number
}
export interface PaginaVencimientos {
  rows: FilaVencimiento[]
  total: number
  page: number
  limit: number
  pages: number
  conteos: { vencidos: number; d30: number; d90: number; d365: number; todos: number }
}
export function useVencimientos(f: FiltrosAnalisis & { rango: RangoVencimiento; tipo?: TipoVencimiento }) {
  return useQuery({
    queryKey: ['dim-incidencias', 'analisis', 'vencimientos', f],
    queryFn: async () => {
      const params: Record<string, string | number> = { page: f.page, limit: f.limit, rango: f.rango }
      if (f.tipo) params.tipo = f.tipo
      if (f.efector) params.efector = f.efector
      if (f.codigoRegistro) params.codigoRegistro = f.codigoRegistro
      if (f.buscar) params.buscar = f.buscar
      const res = await apiClient.get<{ data: PaginaVencimientos }>('/api/v1/dim-incidencias/analisis/vencimientos', { params })
      return res.data.data
    },
  })
}
export interface AlertaVencimiento {
  id: string
  rolSlug: string
  dias: number
  tipo: TipoVencimiento | null
  efector: string | null
  activa: boolean
  rol: { nombre: string }
}
export function useAlertasVencimiento() {
  return useQuery({
    queryKey: ['dim-incidencias', 'alertas-vencimiento'],
    queryFn: async () => (await apiClient.get<{ data: { alertas: AlertaVencimiento[]; roles: { slug: string; nombre: string }[] } }>('/api/v1/dim-incidencias/alertas-vencimiento')).data.data,
  })
}
export function useGuardarAlertaVencimiento() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { id?: string; rolSlug?: string; dias?: number; tipo?: TipoVencimiento | null; efector?: string | null; activa?: boolean }) => {
      const { id, ...body } = a
      return id
        ? (await apiClient.patch(`/api/v1/dim-incidencias/alertas-vencimiento/${id}`, body)).data
        : (await apiClient.post('/api/v1/dim-incidencias/alertas-vencimiento', body)).data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dim-incidencias', 'alertas-vencimiento'] }),
  })
}
export function useEliminarAlertaVencimiento() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => (await apiClient.delete(`/api/v1/dim-incidencias/alertas-vencimiento/${id}`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dim-incidencias', 'alertas-vencimiento'] }),
  })
}
