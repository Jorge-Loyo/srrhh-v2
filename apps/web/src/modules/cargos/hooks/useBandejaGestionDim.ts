import { useQuery } from '@tanstack/react-query'
import type { ConcursoCph, ConcursoCphFilters, PaginatedResponse } from '@srrhh/types'
import { apiClient } from '@/shared/lib/api-client'
import { useHospitales } from '@/shared/hooks/useCatalogos'
import type { DimConcursosResponse } from '@/modules/dim-incidencias/hooks/useDimIncidencias'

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
    c.tipo === 'ceetps' ? (c.ceetps?.concursoCeetpsLegacyId ?? c.id) :
    c.id

  const puesto = puestoReal(c.literalPuesto, c.especialidad)

  return {
    id:                            idNavegacion,
    concursoId:                    c.id,
    cargoId:                       c.codigoCargo ?? '',
    hospitalId:                    c.efector,
    estado:                        c.estado as ConcursoCph['estado'],
    subEstado:                     c.cph?.subEstado ?? null,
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
    designadoRefCuil:              null,
    designadoRefNombre:            null,
    designadoRefIdSialRol:         null,
    suspendido:                    false,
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
    etiquetas: [],
    tipoConcurso: c.tipo,
  } as unknown as ConcursoCph
}

export function useBandejaGestionDim(filters: ConcursoCphFilters) {
  const { data: hospitales } = useHospitales()

  return useQuery({
    // hospitales en el queryKey: re-ejecuta cuando el catálogo carga y los
    // ids de hospital ya se pueden resolver a siglas
    queryKey: ['bandeja-gestion-dim', filters, hospitales?.map((h) => h.id)],
    queryFn: async () => {
      const params: Record<string, string | number> = {
        page:  filters.page  ?? 1,
        limit: filters.limit ?? 50,
      }

      if (filters.search)       params.search       = filters.search
      if (filters.estado)       params.estado       = filters.estado
      if (filters.especialidad) params.especialidad = filters.especialidad
      if (filters.puesto)       params.puesto       = filters.puesto

      // hospitalIds son UUIDs legacy → resolver a siglas para el backend dim
      if (filters.hospitalIds) {
        const ids = filters.hospitalIds.split(',')
        const siglas = ids
          .map((id) => hospitales?.find((h) => h.id === id)?.sigla)
          .filter((s): s is string => !!s)
        if (siglas.length) params.efectorIds = siglas.join(',')
      }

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
      // etapa/subEstado/conduccion/personaOm/validado/etiquetaIds: no aplican a dim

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
