// =============================================================================
// Concursos CEETPS — servicio del módulo (Sprint 27) sobre dim_*
// =============================================================================
// Desde el 11/12/2026 el módulo lee y escribe dim_concurso + dim_concurso_ceetps
// con el mismo contrato que antes (rutas y forma de respuesta). Decisiones y
// motivos en Doc/Planificacion/Sprints/CEETPS_MODULO_SOBRE_DIM.md:
//   D1 estado/sub-estado: se guardan con la regla de dim; la respuesta los traduce
//      al vocabulario del módulo.
//   D2 designación: finaliza el concurso con su designado; no crea ocupación (en
//      dim la ocupación sale de la carga semanal).
//   D3 personas por CUIL (dim_personas).
//   D5 el módulo trabaja desde la etapa 2: los campos de la etapa 1 no se cambian acá.
//   D6 división 1 → 2: jurado, inscriptos, lugares y mínimos son los del principal.
import type { Prisma } from '@prisma/client'
import { aplanarFechasCeetps, errorEnCadenaFechas } from '@srrhh/types'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import type { ConcursosCeetpsQuery, PatchConcursoCeetpsBody, DesignarCeetpsBody, AsignarDesignadoCeetpsBody } from './concursos-ceetps.schema.js'
import { quitarTrazasEtl } from './observaciones.js'
import { crearNotificacion } from '../notificaciones/notificaciones.service.js'
import {
  cargarCeetpsDim,
  cargarCeetpsDimEditable,
  concursoDeDatos,
  fechasDimDelCronograma,
  recalcularEstadoDimTx,
  type ConcursoCeetpsDim,
} from './dim/ceetpsDim.js'
import { camposDelModulo, respuestaModulo } from './dim/respuestaModulo.js'

// Campos cuyo valor string YYYY-MM-DD se guarda como fecha.
const CAMPOS_FECHA = new Set<keyof PatchConcursoCeetpsBody>([
  'fechaCaratulacion',
  'fechaAutorizacion',
  'fechaIfacs',
  'fechaInsal',
  'fechaProyectoDispo',
  'fechaAptoMedico',
  'fechaDispoDesignacion',
  'fechaResolucion',
])

// D5: campos de la etapa 1 (caratulación). Se aceptan solo si no cambian (el wizard
// reenvía todos los campos del formulario); cambiarlos es de Gestión de Cargos.
const CAMPOS_ETAPA1 = [
  'expedienteConcurso',
  'ifAutorizacion',
  'fechaCaratulacion',
  'tipificadorOrigen',
  'puestoCargoSolicitadoId',
  'puestoSolicitado',
  'cambioEspecialidad',
  'docCambioEspecialidad',
] as const

// D6: se guardan en el concurso principal cuando el concurso es un hermano de la división 1 → 2.
const CAMPOS_DEL_PRINCIPAL = new Set(['puntajeMinimoExamen', 'puntajeMinimoCv', 'puntajeMinimoEntrevista'])

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)
const comparable = (v: unknown) => (v instanceof Date ? iso(v) : v ?? null)

// ─── S5-1: listado paginado ──────────────────────────────────────────────────
// En el front con ruta, el listado del módulo es la bandeja dim (useBandejaGestionDim). Este endpoint
// queda por compatibilidad: filtra por estado del módulo y búsqueda; hospitalId/escalafonId eran ids
// de las tablas viejas y no aplican en dim.
const ESTADO_DIM_DEL_MODULO: Record<string, Prisma.DimConcursoWhereInput> = {
  sin_autorizar: { estado: 'no_iniciado' },
  autorizado: { estado: { in: ['autorizado', 'activo'] } },
  en_proceso: { estado: { in: ['autorizado', 'activo'] } },
  finalizado: { estado: { in: ['finalizado', 'suspendido'] } },
  desierto: { ceetps: { subEstado: 'k-desierto' } },
}

export async function listConcursosCeetpsService(query: ConcursosCeetpsQuery) {
  const { page, limit, estado, search } = query
  const where: Prisma.DimConcursoWhereInput = {
    tipo: 'ceetps',
    // Como en el Sprint 27 (excluirNuevoCargoSinAutorizar): el cargo nuevo sin autorizar sigue en la etapa 1.
    NOT: { motivoOrigen: 'nuevo_cargo', estado: 'no_iniciado' },
    ...(estado ? ESTADO_DIM_DEL_MODULO[estado] : {}),
    ...(search && {
      OR: [
        { codigoCargo: { contains: search, mode: 'insensitive' } },
        { eeConcurso: { contains: search, mode: 'insensitive' } },
        { efector: { contains: search, mode: 'insensitive' } },
        { ceetps: { expedienteConcurso: { contains: search, mode: 'insensitive' } } },
        { ceetps: { expedienteDesignacion: { contains: search, mode: 'insensitive' } } },
        { ceetps: { observaciones: { contains: search, mode: 'insensitive' } } },
      ],
    }),
  }
  const [total, filas] = await Promise.all([
    prisma.dimConcurso.count({ where }),
    prisma.dimConcurso.findMany({
      where,
      include: { ceetps: true, efectorRel: { select: { sigla: true, nombre: true } } },
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ])
  const data = filas
    .filter((f): f is typeof f & ConcursoCeetpsDim => !!f.ceetps)
    .map((f) => ({
      ...camposDelModulo(f),
      hospital: { id: f.efector, sigla: f.efector, nombre: f.efectorRel?.nombre ?? f.efector },
      escalafon: { id: f.codigoRegistro, nombre: f.codigoRegistro },
    }))
    .filter((f) => !estado || f.estado === estado)
  return { data, meta: { total, page, limit, pages: Math.ceil(total / limit) } }
}

// ─── S5-1: detalle completo ──────────────────────────────────────────────────
export async function getConcursoCeetpsByIdService(id: string) {
  return respuestaModulo(id)
}

// ─── S5-1: actualizar campos por fase — estado y sub-estado se recalculan (D1) ─
export async function patchConcursoCeetpsService(id: string, body: PatchConcursoCeetpsBody, _usuarioId: string) {
  const c = await cargarCeetpsDimEditable(prisma, id)
  const h = c.ceetps
  const datos = await concursoDeDatos(prisma, c)

  // D5: los campos de la etapa 1 solo se aceptan si no cambian.
  const actuales: Record<string, unknown> = { ...h, expedienteConcurso: h.expedienteConcurso ?? c.eeConcurso }
  const cambiados = CAMPOS_ETAPA1.filter(
    (k) => body[k] !== undefined && comparable(body[k]) !== comparable(actuales[k]),
  )
  if (cambiados.length > 0) {
    throw AppError.badRequest(
      `Los datos de la etapa 1 (${cambiados.join(', ')}) se modifican desde Gestión de Cargos.`,
    )
  }

  // Las fechas del concurso no pueden ir para atrás (solo se controlan las que cambian).
  const errorFechas = errorEnCadenaFechas(
    aplanarFechasCeetps({
      fechaCaratulacion: iso(h.fechaCaratulacion),
      fechaAutorizacion: iso(h.fechaAutorizacion),
      fechaIfacs: iso(h.fechaIfacs),
      fechaInsal: iso(h.fechaInsal),
      fechaAptoMedico: iso(h.fechaAptoMedico),
      fechaDispoDesignacion: iso(h.fechaDispoDesignacion),
      cronograma: (h.cronograma ?? {}) as Record<string, string | null>,
    }),
    aplanarFechasCeetps(body),
  )
  if (errorFechas) throw AppError.badRequest(errorFechas)

  // Etapa 4: el candidato reservado y los que rechazaron deben ser inscriptos de ESTE concurso (D6: del principal).
  const idsInscriptos = [
    ...(body.inscriptoReservadoId ? [body.inscriptoReservadoId] : []),
    ...(body.insalRechazados ?? []),
  ]
  if (idsInscriptos.length > 0) {
    const unicos = [...new Set(idsInscriptos)]
    const propios = await prisma.dimInscriptoCeetps.count({ where: { id: { in: unicos }, concursoId: datos.id } })
    if (propios !== unicos.length) {
      throw AppError.badRequest('El candidato no pertenece a los inscriptos de este concurso')
    }
  }

  const patch: Record<string, unknown> = {}
  const patchPrincipal: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(body) as [keyof PatchConcursoCeetpsBody, unknown][]) {
    if (value === undefined || (CAMPOS_ETAPA1 as readonly string[]).includes(key)) continue
    const destino = CAMPOS_DEL_PRINCIPAL.has(key) ? patchPrincipal : patch
    destino[key] =
      key === 'observaciones' && typeof value === 'string'
        ? quitarTrazasEtl(value)
        : CAMPOS_FECHA.has(key) && typeof value === 'string'
          ? new Date(value)
          : value
  }
  // D1: las fechas del cronograma que usa la regla de dim para ubicar la etapa 3.
  if (body.cronograma) Object.assign(patch, fechasDimDelCronograma(body.cronograma))

  await prisma.$transaction(async (tx) => {
    if (Object.keys(patch).length > 0) {
      await tx.dimConcursoCeetps.update({ where: { concursoId: id }, data: patch as Prisma.DimConcursoCeetpsUncheckedUpdateInput })
    }
    if (Object.keys(patchPrincipal).length > 0) {
      await tx.dimConcursoCeetps.update({ where: { concursoId: datos.id }, data: patchPrincipal as Prisma.DimConcursoCeetpsUncheckedUpdateInput })
    }
    await recalcularEstadoDimTx(tx, id)
  })
  return respuestaModulo(id)
}

/** Persona del designado por CUIL (D3): nombre de dim_personas y, si existe, la persona de la tabla vieja. */
async function designadoPorCuil(cuil: string, nombreManual?: string) {
  const [dim, vieja] = await Promise.all([
    prisma.dimPersonas.findUnique({ where: { cuil }, select: { apellidoNombre: true } }),
    // persona_designada_id apunta a la tabla vieja `personas`: se completa solo si la persona existe ahí.
    prisma.persona.findUnique({ where: { cuil }, select: { id: true } }),
  ])
  return { nombre: nombreManual ?? dim?.apellidoNombre ?? null, personaViejaId: vieja?.id ?? null, existeEnDim: !!dim }
}

// ─── S16-2: registrar designación (D2) ───────────────────────────────────────
// Antes creaba la ocupación en la tabla vieja y marcaba el cargo ocupado. En dim la ocupación sale de
// la carga semanal: acá el concurso queda finalizado con su designado (como la designación dim de CPH).
export async function designarConcursoCeetpsService(id: string, body: DesignarCeetpsBody) {
  const c = await cargarCeetpsDim(prisma, id)
  if (c.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')
  if (c.ceetps.subEstado === 'k-desierto') throw AppError.conflict('El concurso está desierto')
  await cargarCeetpsDimEditable(prisma, id)

  const designado = await designadoPorCuil(body.personaId)
  if (!designado.existeEnDim) throw AppError.notFound('Persona no encontrada')

  if (c.codigoCargo) {
    const ocupante = await prisma.dimActividadHechos.findFirst({
      where: { codigoCargo: c.codigoCargo, fechaHasta: null },
      select: { id: true },
    })
    if (ocupante) throw AppError.conflict('El cargo ya tiene una ocupación activa')
  }

  await prisma.$transaction(async (tx) => {
    await tx.dimConcurso.update({ where: { id }, data: { estado: 'finalizado' } })
    await tx.dimConcursoCeetps.update({
      where: { concursoId: id },
      data: {
        designadoRefCuil: body.personaId,
        designadoRefNombre: designado.nombre,
        designadoRefIdSialRol: body.idSialRol ?? null,
        designadoFechaDesde: new Date(body.fechaDesde),
        personaDesignadaId: designado.personaViejaId,
        subEstado: 'i-designado',
      },
    })
  })

  const cargoCodigo = c.codigoCargo ?? id.slice(0, 8)
  await crearNotificacion({
    tipo:       'autorizacion_resuelta',
    rolSlug:    'concursales_ceetps',
    titulo:     `Designación registrada — ${cargoCodigo}`,
    mensaje:    `${designado.nombre ?? body.personaId} fue designado/a en el cargo ${cargoCodigo}.`,
    origenTipo: 'concurso_ceetps',
    origenId:   id,
    origenKey:  `designacion_ceetps:${id}`,
  })
  return respuestaModulo(id)
}

// ─── Etapa 5: asignar el designado SIN ocupar el cargo ───────────────────────
// Guarda a quien firmó el INSAL, por CUIL (D3): una persona del buscador o una referencia
// (CUIL + nombre). No toca el cargo: pasa a ocupado cuando la persona aparezca en la carga semanal.
export async function asignarDesignadoCeetpsService(id: string, body: AsignarDesignadoCeetpsBody) {
  await cargarCeetpsDimEditable(prisma, id)
  let data: Prisma.DimConcursoCeetpsUncheckedUpdateInput
  if ('refCuil' in body) {
    const designado = await designadoPorCuil(body.refCuil, body.refNombre)
    data = {
      designadoRefCuil: body.refCuil,
      designadoRefNombre: body.refNombre,
      designadoRefIdSialRol: body.idSialRol ?? null,
      designadoFechaDesde: null,
      personaDesignadaId: designado.personaViejaId,
    }
  } else {
    const cuil = (body as { personaId: string }).personaId
    const designado = await designadoPorCuil(cuil)
    if (!designado.existeEnDim) throw AppError.notFound('Persona no encontrada')
    data = {
      designadoRefCuil: cuil,
      designadoRefNombre: designado.nombre,
      designadoRefIdSialRol: null,
      designadoFechaDesde: null,
      personaDesignadaId: designado.personaViejaId,
    }
  }
  await prisma.dimConcursoCeetps.update({ where: { concursoId: id }, data })
  return respuestaModulo(id)
}

// ─── Etapa 5: el candidato no fue apto → vuelve a la asignación de candidato ──
// Guarda en el historial todo lo que se había cargado de su designación, lo
// excluye del orden de mérito (insalRechazados) y deja la Etapa 5 (y la fecha
// INSAL) en blanco para el próximo candidato. El concurso vuelve a la Etapa 4.
// Si el padrón ya enganchó un ID SIAL, ya no se puede devolver.
export async function registrarNoAptoCeetpsService(id: string) {
  const c = await cargarCeetpsDimEditable(prisma, id)
  const h = c.ceetps
  if (h.codigoSial) {
    throw AppError.conflict('El cargo ya tiene un ID SIAL vinculado con el padrón: no se puede devolver el concurso.')
  }

  const inscripto = h.inscriptoReservadoId
    ? await prisma.dimInscriptoCeetps.findUnique({ where: { id: h.inscriptoReservadoId } })
    : null
  const apellidoNombre = inscripto ? `${inscripto.apellido}, ${inscripto.nombre}` : h.designadoRefNombre
  if (!apellidoNombre) throw AppError.conflict('No hay un candidato propuesto para marcar como No apto.')

  const datos = {
    expedienteDesignacion: h.expedienteDesignacion,
    fechaAptoMedico: iso(h.fechaAptoMedico),
    estadoApto: 'NO APTO',
    numeroAptoMedico: h.numeroAptoMedico,
    proyectoResolucion: h.proyectoResolucion,
    dispoDesignacion: h.dispoDesignacion,
    fechaDispoDesignacion: iso(h.fechaDispoDesignacion),
    resoALaFirma: h.resoALaFirma,
    resolucionConvalidacion: h.resolucionConvalidacion,
    fechaIfacs: iso(h.fechaIfacs),
    fechaInsal: iso(h.fechaInsal),
  }

  await prisma.$transaction(async (tx) => {
    await tx.dimDesignacionHistorialCeetps.create({
      data: {
        concursoId: id,
        inscriptoId: inscripto?.id ?? null,
        apellidoNombre,
        cuil: inscripto?.cuil ?? h.designadoRefCuil,
        motivo: 'no_apto',
        numeroNota: h.numeroAptoMedico,
        datos,
      },
    })
    const rechazados = h.insalRechazados ?? []
    await tx.dimConcursoCeetps.update({
      where: { concursoId: id },
      data: {
        expedienteDesignacion: null,
        fechaAptoMedico: null,
        estadoApto: null,
        numeroAptoMedico: null,
        proyectoResolucion: null,
        dispoDesignacion: null,
        fechaDispoDesignacion: null,
        resolucionConvalidacion: null,
        resoALaFirma: null,
        fechaInsal: null,
        inscriptoReservadoId: null,
        insalAceptado: null,
        insalRechazados: inscripto ? [...new Set([...rechazados, inscripto.id])] : rechazados,
        designadoRefCuil: null,
        designadoRefNombre: null,
        designadoRefIdSialRol: null,
        designadoFechaDesde: null,
        personaDesignadaId: null,
      },
    })
    await recalcularEstadoDimTx(tx, id)
  })
  return respuestaModulo(id)
}

export async function listarHistorialDesignacionCeetpsService(id: string) {
  await cargarCeetpsDim(prisma, id)
  const filas = await prisma.dimDesignacionHistorialCeetps.findMany({
    where: { concursoId: id },
    orderBy: { createdAt: 'desc' },
  })
  // Forma del Sprint 27 (concursoCeetpsId).
  return filas.map((f) => ({ ...f, concursoCeetpsId: f.concursoId }))
}
