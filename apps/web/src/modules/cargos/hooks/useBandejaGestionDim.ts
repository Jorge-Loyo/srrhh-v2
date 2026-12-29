import { useQuery } from '@tanstack/react-query'
import type { ConcursoCph, ConcursoCphFilters, PaginatedResponse } from '@srrhh/types'
import { apiClient } from '@/shared/lib/api-client'
import type { DimConcursosResponse } from '@/modules/dim-incidencias/hooks/useDimIncidencias'

// Filtros propios de la bandeja dim_*, además de los de ConcursoCphFilters.
export interface FiltrosDim {
  /** Filtro rápido por tipo de concurso (dim_concurso.tipo). */
  tipo?: 'cph' | 'ceetps'
  /** Carrera: dim_carreras.codigo_registro. */
  carrera?: string
  /** Puesto: dim_tipos_cargos.id. */
  tipoCargoId?: number
  /** Especialidad: dim_especialidades.id. */
  especialidadId?: number
  /** Solo concursos desde esta etapa (/concursos/cph y /concursos/ceetps usan 2). */
  etapaDesde?: number
  /** Solo los concursos de los efectores asignados al usuario. */
  misEfectores?: boolean
}
const NOMBRES_CARRERA = [
  'nueva carrera profesional hospitalaria',
  'nueva carrera enfermería',
  'ceetps',
]

// El listado de concursos dim ya no trae `literalPuesto` (el modelo guarda tipo de cargo y especialidad
// por id): sin esta tolerancia `.toLowerCase()` rompía y la bandeja entera quedaba en error.
function puestoReal(literalPuesto: string | null | undefined, especialidad: string | null): string {
  const literal = literalPuesto ?? ''
  const esCarrera = NOMBRES_CARRERA.some((s) => literal.toLowerCase().includes(s))
  return esCarrera && especialidad ? especialidad : literal
}

function dimToCph(c: DimConcursosResponse['rows'][number]): ConcursoCph {
  const idNavegacion =
    c.tipo === 'cph'    ? (c.cph?.concursoCphLegacyId    ?? c.id) :
    c.tipo === 'ceetps' ? c.id :
    c.id

  const puesto = puestoReal(c.literalPuesto, c.especialidad)

  return {
    id:                            idNavegacion,
    concursoId:                    c.id,
    cargoId:                       c.codigoCargo ?? '',
    hospitalId:                    c.efector,
    estado:                        c.estado as ConcursoCph['estado'],
    subEstado:                     c.cph?.subEstado ?? c.ceetps?.subEstado ?? null,
    subEstado3:                    c.cph?.subEstado3 ?? null,
    especialidadSolicitada:        c.especialidad ?? null,
    puestoSolicitado:              puesto,
    puestoCargoSolicitadoId:       null,
    especialidadPuestoSolicitadaId: null,
    eeBaja:                        c.eeBaja ?? null,
    eeCreacion:                    c.eeCreacion ?? null,
    docRespaldatoria:              c.docRespaldatoria ?? null,
    fechaBaja:                     c.cph?.fechaBaja ?? c.ceetps?.fechaBaja ?? null,
    eeConcurso:                    c.eeConcurso ?? null,
    fechaEeConcurso:               c.fechaEeConcurso ?? null,
    ifAutorizacion:                c.cph?.ifAutorizacion ?? c.ceetps?.ifAutorizacion ?? null,
    fechaAutorizacion:             c.cph?.fechaAutorizacion ?? c.ceetps?.fechaAutorizacion ?? null,
    sorteoJurado:                  null,
    tipoGestion:                   (c.cph?.tipoGestion ?? c.ceetps?.tipoGestion ?? null) as ConcursoCph['tipoGestion'],
    disposicion:                   null,
    fechaInscDesde:                null,
    fechaInscHasta:                null,
    inscripcionCerrada:            false,
    fechaCierreInscripcion:        null,
    presentadosConfirmados:        false,
    ordenMeritoConfirmado:         false,
    fechaExamen:                   null,
    fechaOrdenMerito:              null,
    fechaIfacs:                    null,
    fechaInsal:                    null,
    eeDesignacion:                 null,
    cargaDocumentacion:            null,
    fechaAptoMedico:               null,
    fechaIte:                      null,
    proyectoResolucion:            null,
    resoALaFirma:                  null,
    resolucionDesignacion:         null,
    fechaResolucion:               null,
    cargoSial:                     null,
    dispoDesierta:                 null,
    fechaDispoDesierta:            null,
    cantidadCargos:                1,
    personaDesignadaId:            null,
    designadoRefCuil:              c.cph?.designadoRefCuil ?? null,
    designadoRefNombre:            c.cph?.designadoRefNombre ?? null,
    designadoRefIdSialRol:         null,
    suspendido:                    c.cph?.suspendido ?? c.ceetps?.suspendido ?? false,
    ifacs:                         null,
    insal:                         null,
    insalAceptado:                 null,
    insalRechazados:               [],
    inscriptoReservadoId:          null,
    validado:                      false,
    validadoAt:                    null,
    validadoIdSialRol:             null,
    cambioEspecialidad:            false,
    motivoCambioEspecialidad:      null,
    qInscriptos:                   null,
    pendienteAutorizacion:         false,
    aprobadoDirector:              false,
    siglaSolicitada:               null,
    codigoRegistroSolicitadoId:    null,
    observaciones:                 c.observaciones ?? null,
    createdAt:                     c.createdAt,
    updatedAt:                     c.updatedAt,
    hospital: {
      id:     c.efector,
      sigla:  c.efector,
      nombre: c.efectorRel.nombre ?? c.efector,
    } as ConcursoCph['hospital'],
    concurso: {
      id:             c.id,
      motivoConcurso: c.motivoOrigen as ConcursoCph['concurso']['motivoConcurso'],
      cargo: {
        id:                 c.codigoCargo ?? c.id,
        codigo:             c.codigoCargo ?? '',
        literalPuesto:      puesto,
        especialidad:       c.especialidad ?? null,
        especialidadLegacy: c.especialidad ?? null,
        descripcionRepa:    c.carreraRel?.litCodReg ?? null,
        codigoRepa:         c.codigoRegistro,
        expediente:         null,
      } as ConcursoCph['concurso']['cargo'],
      persona: null,
    } as ConcursoCph['concurso'],
    // dim_etiquetas_concurso → etiquetas planas que espera EtiquetasControl
    etiquetas: (c.etiquetas ?? []).map((e) => ({ id: e.etiqueta.id, nombre: e.etiqueta.nombre, color: e.etiqueta.color })),
    // dim_concurso.etapa: el stepper lo resuelve con pasoConcurso (sub-estado + etapa)
    etapa: c.etapa ?? null,
    tipoConcurso: c.tipo,
  } as unknown as ConcursoCph
}

export function paramsBandeja(filters: ConcursoCphFilters & FiltrosDim): Record<string, string | number> {
  const params: Record<string, string | number> = {
    page:  filters.page  ?? 1,
    limit: filters.limit ?? 50,
  }

  if (filters.search)       params.search       = filters.search
  if (filters.estado)       params.estado       = filters.estado
  if (filters.especialidad) params.especialidad = filters.especialidad
  if (filters.puesto)       params.puesto       = filters.puesto

  // hospitalIds: en esta bandeja son siglas de dim_efectores (CSV), tal cual las espera la API
  if (filters.hospitalIds)    params.efectorIds     = filters.hospitalIds
  if (filters.tipo)           params.tipo           = filters.tipo
  if (filters.misEfectores)   params.misEfectores   = 'true'
  if (filters.etapaDesde)     params.etapaDesde     = filters.etapaDesde
  if (filters.carrera)        params.codigoRegistro = filters.carrera
  if (filters.tipoCargoId)    params.tipoCargoId    = filters.tipoCargoId
  if (filters.especialidadId) params.especialidadId = filters.especialidadId
  if (filters.ordenarPor)     params.ordenarPor     = filters.ordenarPor
  if (filters.orden)          params.orden          = filters.orden
  // origen → motivoOrigen
  // origen → tipo de origen (la API lo traduce a los motivos del Actualizador y del sistema)
  const origen = filters.origen as string | undefined
  if (origen === 'baja') params.tipoOrigen = 'alta_por_baja'
  else if (origen === 'ampliacion' || origen === 'retencion' || origen === 'cobertura') params.tipoOrigen = origen

  // rangos de fecha
  if (filters.fechaBajaDesde)       params.fechaBajaDesde     = filters.fechaBajaDesde
  if (filters.fechaBajaHasta)       params.fechaBajaHasta     = filters.fechaBajaHasta
  if (filters.fechaEeConcursoDesde) params.fechaConcursoDesde = filters.fechaEeConcursoDesde
  if (filters.fechaEeConcursoHasta) params.fechaConcursoHasta = filters.fechaEeConcursoHasta
  if (filters.etapa)       params.etapa       = filters.etapa
  if (filters.etiquetaIds) params.etiquetaIds = filters.etiquetaIds
  if (filters.subEstado)   params.subEstado   = filters.subEstado
  if (filters.conduccion !== undefined) params.conduccion = String(filters.conduccion)
  if (filters.conFaltantes) params.conFaltantes = 'true'
  if (filters.personaOm !== undefined) params.personaOm = String(filters.personaOm)
  if (filters.validado !== undefined)  params.validado  = String(filters.validado)
  return params
}

export function useBandejaGestionDim(filters: ConcursoCphFilters & FiltrosDim) {
  return useQuery({
    queryKey: ['bandeja-gestion-dim', filters],
    queryFn: async () => {
      const params = paramsBandeja(filters)

      const res = await apiClient.get<DimConcursosResponse>(
        '/api/v1/dim-incidencias/concursos',
        { params },
      )

      const paginado: PaginatedResponse<ConcursoCph> = {
        data: res.data.rows.map(dimToCph),
        meta: {
          page:  res.data.page,
          limit: res.data.limit,
          total: res.data.total,
          pages: res.data.pages,
        },
      }
      return paginado
    },
    placeholderData: (prev) => prev,
  })
}

export interface DimConcursosCatalogos {
  carreras: { codigoRegistro: string; litCodReg: string }[]
  puestos: { id: number; nombre: string; codigoRegistro: string }[]
  especialidades: { id: number; nombre: string; tipoCargoid: number }[]
  efectores: { sigla: string; nombre: string | null }[]
}

// Catálogos de los filtros (carrera, puesto, especialidad, siglas): solo lo que usan los concursos dim_*.
export function useConcursosDimCatalogos(habilitado = true) {
  return useQuery({
    queryKey: ['dim-concursos-catalogos'],
    enabled: habilitado,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await apiClient.get<{ data: DimConcursosCatalogos }>('/api/v1/dim-incidencias/concursos/catalogos')
      return res.data.data
    },
  })
}

/** Efectores asignados al usuario (dim_usuario_efectores). */
export function useMisEfectores(enabled = true) {
  return useQuery({
    queryKey: ['mis-efectores'],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => (await apiClient.get<{ data: string[] }>('/api/v1/dim-incidencias/mis-efectores')).data.data,
  })
}
