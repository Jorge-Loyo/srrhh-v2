import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import type {
  DimConcursosCphQuery,
  DimPatchConcursoCphBody,
  DimSuspenderConcursoCphBody,
  DimDeclararDesiertoBody,
  DimDesignarCphBody,
  DimAsignarDesignadoCphBody,
} from '../../dominio/concursos/dim-concursos-cph.schema.js'
import {
  calcDimConcursoCph,
  DIM_SUB_ESTADO_3_SQL_PG,
  DIM_SUB_ESTADOS_POR_ETAPA,
  type DimConcursoCphCalcInput,
} from '../../dominio/concursos/dim-concursosCph.calc.js'
import {
  dimAutorizacionParaCalc,
  dimDebeSolicitarAperturaNuevoCargo,
  dimEsNuevoCargoSinAutorizar,
  DIM_MENSAJE_BLOQUEO_ETAPA_2,
  dimExcluirNuevoCargoSinAutorizar,
  dimValidarBloqueoEtapa2,
} from '../../dominio/concursos/dim-autorizacionNuevoCargo.js'
import { crearAutorizacion } from '../../dominio/autorizaciones/permisos.js'
import { autoAprobarConcurso } from '../../dominio/concursos/autoAprobar.js'
import { resolverSlugPorPermiso, usuarioPuedeResolverSgrasv } from '../../dominio/autorizaciones/resolutores.js'
import { crearNotificacion } from '../../dominio/notificaciones/crear.js'
import { cerrarTareasDeConcurso } from '../../dominio/tareas/pendientes.js'
import { recalcularSubEstado } from '../../dominio/cargos/subEstado.repo.js'
import { notificarSgrasvYHijos } from '../../dominio/notificaciones/notificarSgrasv.js'
import { cargoDeSuspendidoANoVigenteTx, rechazarCamposDeEtapa1, CAMPOS_ETAPA1_CPH } from '../../dominio/concursos/etapa1.service.js'

// ─── Include base ────────────────────────────────────────────────────────────
const includeCph = {
  efectorRel:  { select: { sigla: true, nombre: true } },
  cph: {
    include: {
      puestoCargoSolicitado:    true,
      codigoRegistroSolicitado: true,
      personaDesignada:         true,
      inscriptoReservado:       true,
      saltoOmIntegrante:        { include: { ordenMerito: { select: { id: true, concursoId: true } } } },
      sorteosJurado:            { include: { miembros: true }, orderBy: { createdAt: 'desc' as const }, take: 1 },
      ordenesMerito:            { include: { integrantes: { orderBy: { posicion: 'asc' as const } } } },
    },
  },
  desiertos: { orderBy: { nroRonda: 'asc' as const } },
  etiquetas: { include: { etiqueta: true } },
  incidencia: { select: { id: true, tipo: true } },
} satisfies Prisma.DimConcursoInclude

function flatEtiquetas<T extends { etiquetas?: { etiqueta: { activo: boolean; nombre: string } }[] }>(row: T): T {
  if (!row?.etiquetas) return row
  return {
    ...row,
    etiquetas: row.etiquetas
      .map((e) => e.etiqueta)
      .filter((e) => e.activo)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
  } as unknown as T
}

// ─── Construir ConcursoCphCalcInput desde DimConcurso + DimConcursoCph ───────
export function toCalcInput(
  padre: { eeBaja: string | null; eeConcurso: string | null } | null,
  cph: Partial<DimConcursoCphCalcInput> & { saltoOmAt?: Date | null },
): DimConcursoCphCalcInput {
  return {
    suspendido:           cph.suspendido           ?? false,
    eeBaja:               padre?.eeBaja ?? null,
    eeConcurso:           padre?.eeConcurso ?? null,
    fechaBaja:            cph.fechaBaja            ?? null,
    ifAutorizacion:       cph.ifAutorizacion       ?? null,
    fechaAutorizacion:    cph.fechaAutorizacion    ?? null,
    sorteoJurado:         cph.sorteoJurado         ?? null,
    disposicion:          cph.disposicion          ?? null,
    fechaInscDesde:       cph.fechaInscDesde       ?? null,
    fechaInscHasta:       cph.fechaInscHasta       ?? null,
    inscripcionCerrada:   cph.inscripcionCerrada   ?? false,
    ordenMeritoConfirmado: cph.ordenMeritoConfirmado ?? false,
    fechaExamen:          cph.fechaExamen          ?? null,
    fechaOrdenMerito:     cph.fechaOrdenMerito     ?? null,
    fechaIfacs:           cph.fechaIfacs           ?? null,
    fechaInsal:           cph.fechaInsal           ?? null,
    eeDesignacion:        cph.eeDesignacion        ?? null,
    cargaDocumentacion:   cph.cargaDocumentacion   ?? null,
    fechaAptoMedico:      cph.fechaAptoMedico      ?? null,
    fechaIte:             cph.fechaIte             ?? null,
    proyectoResolucion:   cph.proyectoResolucion   ?? null,
    resoALaFirma:         cph.resoALaFirma         ?? null,
    resolucionDesignacion: cph.resolucionDesignacion ?? null,
    fechaResolucion:      cph.fechaResolucion      ?? null,
    cargoSial:            cph.cargoSial            ?? null,
    dispoDesierta:        cph.dispoDesierta        ?? null,
    fechaDispoDesierta:   cph.fechaDispoDesierta   ?? null,
    validado:             cph.validado             ?? false,
    validadoIdSialRol:    cph.validadoIdSialRol    ?? null,
    saltoPorOm:           cph.saltoOmAt != null,
  }
}

const CAMPOS_FECHA_CPH = new Set<keyof DimPatchConcursoCphBody>([
  'fechaBaja', 'fechaAutorizacion', 'sorteoJurado',
  'fechaInscDesde', 'fechaInscHasta', 'fechaExamen', 'fechaOrdenMerito',
  'fechaIfacs', 'fechaInsal', 'fechaAptoMedico', 'fechaIte',
  'fechaResolucion', 'fechaDispoDesierta',
])

// ─── LIST ────────────────────────────────────────────────────────────────────
export async function listDimConcursosCphService(
  query: DimConcursosCphQuery,
  opts: { soloEtapa1Superada?: boolean } = {},
) {
  const {
    page, limit, efector, efectorIds, estado, subEstado, subEstado3, etapa,
    suspendido, pendienteAutorizacion, search, especialidad, puesto,
    etiquetaIds, personaOm, validado, ordenarPor, orden,
    fechaBajaDesde, fechaBajaHasta, fechaEeConcursoDesde, fechaEeConcursoHasta,
  } = query
  const offset = (page - 1) * limit

  // subEstado3 se recalcula en SQL (depende de fecha de hoy)
  let subEstado3Ids: string[] | undefined
  if (subEstado3) {
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT dc.id
      FROM dim_concurso dc
      JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
      WHERE (${Prisma.raw(DIM_SUB_ESTADO_3_SQL_PG)}) = ${subEstado3}
    `)
    subEstado3Ids = rows.map((r) => r.id)
  }

  let searchIds: string[] | undefined
  if (search) {
    const like = `%${search}%`
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT DISTINCT dc.id
      FROM dim_concurso dc
      LEFT JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
      WHERE unaccent(dc.efector)                              ILIKE unaccent(${like})
         OR unaccent(dc.literal_puesto)                      ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.especialidad,''))            ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.codigo_cargo,''))            ILIKE unaccent(${like})
         OR unaccent(coalesce(cph.ee_designacion,''))         ILIKE unaccent(${like})
         OR unaccent(coalesce(cph.resolucion_designacion,'')) ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.ee_baja,''))                 ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.ee_concurso,''))             ILIKE unaccent(${like})
    `)
    searchIds = rows.map((r) => r.id)
  }

  let especialidadIds: string[] | undefined
  if (especialidad) {
    const like = `%${especialidad}%`
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT DISTINCT dc.id FROM dim_concurso dc
      LEFT JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
      WHERE unaccent(coalesce(cph.especialidad_solicitada,'')) ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.especialidad,''))             ILIKE unaccent(${like})
    `)
    especialidadIds = rows.map((r) => r.id)
  }

  let puestoIds: string[] | undefined
  if (puesto) {
    const like = `%${puesto}%`
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT DISTINCT dc.id FROM dim_concurso dc
      LEFT JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
      WHERE unaccent(coalesce(cph.puesto_solicitado,'')) ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.literal_puesto,''))     ILIKE unaccent(${like})
    `)
    puestoIds = rows.map((r) => r.id)
  }

  const idFilters = [subEstado3Ids, searchIds, especialidadIds, puestoIds].filter((x): x is string[] => x !== undefined)
  let idIn: string[] | undefined
  if (idFilters.length > 0) {
    idIn = idFilters.reduce((acc, cur) => acc.filter((id) => cur.includes(id)))
  }

  const estadoWhere: Prisma.DimConcursoWhereInput =
    estado === 'suspendido'
      ? { cph: { is: { suspendido: true } } }
      : estado
        ? { estado, cph: { is: { suspendido: false } } }
        : {}

  let etapaWhere: Prisma.DimConcursoWhereInput = {}
  if (etapa === 1) {
    const todas2a5 = [
      ...DIM_SUB_ESTADOS_POR_ETAPA[2], ...DIM_SUB_ESTADOS_POR_ETAPA[3],
      ...DIM_SUB_ESTADOS_POR_ETAPA[4], ...DIM_SUB_ESTADOS_POR_ETAPA[5],
    ]
    etapaWhere = { cph: { is: { NOT: { subEstado: { in: todas2a5 } } } } }
  } else if (etapa) {
    etapaWhere = { cph: { is: { subEstado: { in: DIM_SUB_ESTADOS_POR_ETAPA[etapa as 2 | 3 | 4 | 5] } } } }
  }

  const rangoFechaBaja = fechaBajaDesde || fechaBajaHasta
    ? {
        ...(fechaBajaDesde && { gte: new Date(`${fechaBajaDesde}T00:00:00.000`) }),
        ...(fechaBajaHasta && { lte: new Date(`${fechaBajaHasta}T23:59:59.999`) }),
      }
    : undefined

  void fechaEeConcursoDesde; void fechaEeConcursoHasta

  const where: Prisma.DimConcursoWhereInput = {
    tipo: 'cph',
    ...(etapa !== undefined && { AND: [etapaWhere] }),
    ...(efectorIds?.length ? { efector: { in: efectorIds } } : efector ? { efector } : {}),
    ...estadoWhere,
    ...(subEstado && { cph: { is: { subEstado } } }),
    ...(suspendido !== undefined && { cph: { is: { suspendido } } }),
    ...(pendienteAutorizacion !== undefined && { cph: { is: { pendienteAutorizacion } } }),
    ...(idIn !== undefined && { id: { in: idIn } }),
    ...(etiquetaIds?.length && { etiquetas: { some: { etiquetaId: { in: etiquetaIds } } } }),
    ...(personaOm === true && { cph: { is: { OR: [{ inscriptoReservadoId: { not: null } }, { personaDesignadaId: { not: null } }] } } }),
    ...(personaOm === false && { cph: { is: { inscriptoReservadoId: null, personaDesignadaId: null } } }),
    ...(validado !== undefined && { cph: { is: { validado } } }),
    ...(rangoFechaBaja && { cph: { is: { fechaBaja: rangoFechaBaja } } }),
    // dim_concurso no guarda la fecha del EE de concurso (ee_concurso es texto): el filtro por fecha no aplica.
  }

  if (opts.soloEtapa1Superada) {
    const previo = where.AND === undefined ? [] : Array.isArray(where.AND) ? where.AND : [where.AND]
    where.AND = [...previo, dimExcluirNuevoCargoSinAutorizar()]
  }

  const campoOrden = ordenarPor === 'fecha_baja' ? 'fechaBaja' : 'createdAt'
  const orderBy: Prisma.DimConcursoOrderByWithRelationInput[] =
    campoOrden === 'fechaBaja'
      ? [{ cph: { fechaBaja: { sort: orden, nulls: 'last' } } }, { createdAt: 'desc' }]
      : [{ createdAt: orden }]

  const [total, data] = await Promise.all([
    prisma.dimConcurso.count({ where }),
    prisma.dimConcurso.findMany({ where, include: includeCph, orderBy, skip: offset, take: limit }),
  ])

  return {
    data: data.map(flatEtiquetas),
    meta: { total, page, limit, pages: Math.ceil(total / limit) },
  }
}

// ─── GET BY ID ───────────────────────────────────────────────────────────────
export async function getDimConcursoCphByIdService(id: string) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: includeCph })
  if (!concurso || concurso.tipo !== 'cph') throw AppError.notFound('Concurso CPH no encontrado')

  const [autorizacionPendiente, rechazada] = await Promise.all([
    prisma.dimAutorizacion.findFirst({
      where: { referenciaId: id, tipo: 'concurso_cph', estado: 'pendiente' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, resolverPorRolSlug: true, createdAt: true },
    }),
    prisma.dimAutorizacion.findFirst({
      where: { referenciaId: id, tipo: 'concurso_cph', estado: 'rechazada' },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true, observaciones: true, updatedAt: true,
        resueltoPor: { select: { nombre: true, apellido: true, username: true } },
      },
    }),
  ])

  const ultimaAutorizacionRechazada =
    !autorizacionPendiente && rechazada
      ? {
          id: rechazada.id,
          observaciones: rechazada.observaciones,
          resueltaAt: rechazada.updatedAt,
          resueltaPor: rechazada.resueltoPor
            ? [rechazada.resueltoPor.nombre, rechazada.resueltoPor.apellido].filter(Boolean).join(' ') || rechazada.resueltoPor.username
            : null,
        }
      : null

  return { ...flatEtiquetas(concurso), autorizacionPendiente, ultimaAutorizacionRechazada }
}

// ─── PATCH ───────────────────────────────────────────────────────────────────
export async function patchDimConcursoCphService(id: string, body: DimPatchConcursoCphBody, usuarioId: string) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: includeCph })
  if (!concurso || concurso.tipo !== 'cph') throw AppError.notFound('Concurso CPH no encontrado')
  const cph = concurso.cph
  if (!cph) throw AppError.notFound('Datos CPH no encontrados')

  dimValidarBloqueoEtapa2({ motivoOrigen: concurso.motivoOrigen, eeCreacion: concurso.eeCreacion }, body)

  // Etapa 4: el reservado debe ser un inscripto de este concurso y no estar rechazado; el INSAL exige reservado.
  if (body.inscriptoReservadoId) {
    const rechazados = body.insalRechazados ?? (cph as { insalRechazados?: string[] }).insalRechazados ?? []
    if (rechazados.includes(body.inscriptoReservadoId)) throw AppError.conflict('El inscripto ya rechazó el cargo (INSAL); elegí a otro candidato')
    const reservado = await prisma.dimInscriptoCph.findFirst({ where: { id: body.inscriptoReservadoId, concursoId: id }, select: { id: true } })
    if (!reservado) throw AppError.conflict('El inscripto reservado no pertenece a este concurso')
  }
  if (body.insal || body.fechaInsal) {
    const reservadoFinal = body.inscriptoReservadoId !== undefined ? body.inscriptoReservadoId : (cph as { inscriptoReservadoId?: string | null }).inscriptoReservadoId
    if (!reservadoFinal) throw AppError.conflict('Reservá un candidato del orden de mérito antes de cargar el INSAL')
  }

  const eeConcursoAnterior = (concurso as Record<string, unknown>).eeConcurso as string | null ?? null
  const eeConcursoCargadoPorPrimeraVez = !eeConcursoAnterior && !!body.eeConcurso
  const eeConcursoModificado = !!eeConcursoAnterior && body.eeConcurso !== undefined && body.eeConcurso !== eeConcursoAnterior
  const camposProtegidos: (keyof DimPatchConcursoCphBody)[] = ['especialidadSolicitada', 'puestoSolicitado', 'puestoCargoSolicitadoId']
  const tieneCambioProtegido = !cph.pendienteAutorizacion && (eeConcursoModificado || camposProtegidos.some((k) => body[k] !== undefined))

  const eeConcursoResuelto = body.eeConcurso !== undefined ? body.eeConcurso : eeConcursoAnterior
  const tocaEtapa1 = body.eeConcurso !== undefined || body.ifAutorizacion !== undefined
  const concursoBase = { motivoOrigen: concurso.motivoOrigen, eeCreacion: concurso.eeCreacion }

  const solicitaAutorizacionApertura = dimEsNuevoCargoSinAutorizar(concursoBase)
    ? dimDebeSolicitarAperturaNuevoCargo({
        concurso: concursoBase,
        eeConcurso: eeConcursoResuelto,
        tocaEtapa1,
        pendienteAutorizacion: cph.pendienteAutorizacion,
        requiereAutorizacionDoble: false,
        tieneCambioProtegido,
      })
    : !tieneCambioProtegido && !cph.pendienteAutorizacion && eeConcursoCargadoPorPrimeraVez

  const autoAprobar =
    solicitaAutorizacionApertura &&
    dimEsNuevoCargoSinAutorizar(concursoBase) &&
    (await usuarioPuedeResolverSgrasv(prisma, usuarioId))

  // Patch del padre (eeBaja, eeCreacion, eeConcurso van en dim_concurso)
  const patchPadre: Prisma.DimConcursoUpdateInput = {}
  if (body.eeBaja !== undefined) patchPadre.eeBaja = body.eeBaja
  if (body.eeCreacion !== undefined) patchPadre.eeCreacion = body.eeCreacion
  if (body.eeConcurso !== undefined) (patchPadre as Record<string, unknown>).eeConcurso = body.eeConcurso
  if (autoAprobar) (patchPadre as Record<string, unknown>).eeCreacion = concurso.eeCreacion ?? new Date().toISOString().slice(0, 10)

  // Patch del hijo (todos los demás campos)
  const patchCph: Prisma.DimConcursoCphUpdateInput = {}
  const skipKeys = new Set(['eeBaja', 'eeCreacion', 'eeConcurso'])
  for (const [key, value] of Object.entries(body) as [keyof DimPatchConcursoCphBody, unknown][]) {
    if (value === undefined || skipKeys.has(key)) continue
    if (key === 'puestoCargoSolicitadoId') {
      patchCph.puestoCargoSolicitado = value ? { connect: { id: value as string } } : { disconnect: true }
      continue
    }
    if (key === 'codigoRegistroSolicitadoId') {
      patchCph.codigoRegistroSolicitado = value ? { connect: { id: value as string } } : { disconnect: true }
      continue
    }
    if (key === 'personaDesignadaId') {
      patchCph.personaDesignada = value ? { connect: { id: value as string } } : { disconnect: true }
      continue
    }
    if (key === 'inscriptoReservadoId') {
      patchCph.inscriptoReservado = value ? { connect: { id: value as string } } : { disconnect: true }
      continue
    }
    const isFecha = CAMPOS_FECHA_CPH.has(key)
    ;(patchCph as Record<string, unknown>)[key] = isFecha && typeof value === 'string' ? new Date(value) : value
  }

  // Atajo cargoSial → validado
  if (body.cargoSial && body.cargoSial !== '' && !cph.validado) {
    patchCph.validado = true
    patchCph.validadoAt = new Date()
  }

  if (tieneCambioProtegido || solicitaAutorizacionApertura) patchCph.pendienteAutorizacion = true
  // Solo el PATCH de etapa 1 (o uno que lo pida explícito) puede apagar la autorización pendiente;
  // los PATCH de etapas 2 a 5 no tocan el flag.
  else if ((tocaEtapa1 || body.pendienteAutorizacion !== undefined) && !body.pendienteAutorizacion) patchCph.pendienteAutorizacion = false

  // Recalcular estado
  const eeConcursoActual = (concurso as Record<string, unknown>).eeConcurso as string | null ?? null
  const padreResuelto = { eeBaja: body.eeBaja ?? concurso.eeBaja ?? null, eeConcurso: body.eeConcurso !== undefined ? body.eeConcurso : eeConcursoActual }
  const cphResuelto = { ...cph, ...(patchCph as object) }
  const calc = calcDimConcursoCph({
    ...toCalcInput(padreResuelto, cphResuelto as Parameters<typeof toCalcInput>[1]),
    autorizacionNuevoCargo: dimAutorizacionParaCalc(concursoBase, {
      pendiente: cph.pendienteAutorizacion || (tieneCambioProtegido || solicitaAutorizacionApertura),
      autoAprobar,
    }),
  })

  patchCph.subEstado = calc.subEstado

  // Mapear estado calc → DimEstadoConcurso del padre
  const estadoDim = calc.estado === 'no_iniciado' ? 'no_iniciado'
    : calc.estado === 'activo' ? 'activo'
    : calc.estado === 'finalizado' ? 'finalizado'
    : 'suspendido'
  patchPadre.estado = estadoDim

  const updated = autoAprobar
    ? await prisma.$transaction(async (tx) => {
        await tx.dimConcurso.update({ where: { id }, data: patchPadre })
        const r = await tx.dimConcursoCph.update({ where: { concursoId: id }, data: patchCph })
        await cerrarTareasDeConcurso(tx as typeof prisma, id)
        await autoAprobarConcurso(tx, { tipo: 'concurso_cph', referenciaId: id, concursoId: id, usuarioId })
        await notificarSgrasvYHijos({
          tipo: 'autorizacion_pendiente',
          titulo: `Concurso autorizado automáticamente — ${concurso.codigoCargo ?? id.slice(0, 8)}`,
          mensaje: `El concurso ${concurso.codigoCargo ?? id.slice(0, 8)} fue autorizado automáticamente.`,
          origenTipo: 'dim_concurso', origenId: id,
          origenKey: `autorizacion_automatica:${id}`,
        }, tx)
        return r
      })
    : await prisma.$transaction(async (tx) => {
        if (Object.keys(patchPadre).length) await tx.dimConcurso.update({ where: { id }, data: patchPadre })
        return tx.dimConcursoCph.update({ where: { concursoId: id }, data: patchCph })
      })

  if (!autoAprobar && (tieneCambioProtegido || solicitaAutorizacionApertura)) {
    await prisma.$transaction(async (tx) => {
      await cerrarTareasDeConcurso(tx as typeof prisma, id)
      const pendiente = await tx.dimAutorizacion.findFirst({ where: { referenciaId: id, tipo: 'concurso_cph', estado: 'pendiente' } })
      if (!pendiente) {
        const slug = await resolverSlugPorPermiso(tx, 'autorizaciones', 'resolver_sgrasv')
        await crearAutorizacion(tx as typeof prisma, { tipo: 'concurso_cph', referenciaId: id, referenciaTipo: 'dim_concurso', solicitadoPorId: usuarioId, resolverPorRolSlug: slug })
      }
    })
  } else if (!autoAprobar && eeConcursoCargadoPorPrimeraVez) {
    await crearNotificacion({
      tipo: 'autorizacion_pendiente',
      rolSlug: 'concursales_cph',
      titulo: `Nuevo expediente de concurso — ${concurso.codigoCargo ?? id.slice(0, 8)}`,
      mensaje: `Se cargó el expediente ${body.eeConcurso} para el concurso ${concurso.codigoCargo ?? id.slice(0, 8)}.`,
      origenTipo: 'dim_concurso', origenId: id,
      origenKey: `ee_concurso_cargado:${id}`,
    })
  }

  return updated
}

// ─── SUSPENDER ───────────────────────────────────────────────────────────────
export async function suspenderDimConcursoCphService(id: string, body: DimSuspenderConcursoCphBody) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: { cph: true } })
  if (!concurso || concurso.tipo !== 'cph') throw AppError.notFound('Concurso CPH no encontrado')
  const cph = concurso.cph!
  if (concurso.estado === 'finalizado') throw AppError.conflict('No se puede modificar un concurso finalizado')
  if (cph.suspendido === body.suspendido) throw AppError.conflict(body.suspendido ? 'El concurso ya está suspendido' : 'El concurso no está suspendido')

  const eeConcursoSusp = (concurso as Record<string, unknown>).eeConcurso as string | null ?? null
  const calc = calcDimConcursoCph(toCalcInput({ eeBaja: concurso.eeBaja ?? null, eeConcurso: eeConcursoSusp }, { ...cph, suspendido: body.suspendido }))
  const estadoDim = calc.estado === 'finalizado' ? 'finalizado' : calc.estado === 'suspendido' ? 'suspendido' : calc.estado === 'activo' ? 'activo' : 'no_iniciado'

  return prisma.$transaction(async (tx) => {
    await tx.dimConcurso.update({ where: { id }, data: { estado: estadoDim } })
    // p-suspendido = concurso cancelado: su cargo vacante pasa a No vigente.
    if (body.suspendido) await cargoDeSuspendidoANoVigenteTx(tx, concurso.codigoCargo)
    return tx.dimConcursoCph.update({
      where: { concursoId: id },
      data: { suspendido: body.suspendido, ...(body.observaciones !== undefined && { observaciones: body.observaciones }), subEstado: calc.subEstado },
    })
  })
}

// ─── DECLARAR DESIERTO ───────────────────────────────────────────────────────
export async function declararDesiertoDimCphService(id: string, body: DimDeclararDesiertoBody, usuarioId: string) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: { cph: true } })
  if (!concurso || concurso.tipo !== 'cph') throw AppError.notFound('Concurso CPH no encontrado')
  const cph = concurso.cph!
  if (concurso.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')
  // Mismo bloqueo que el resto de las acciones de etapa 2+ (nuevo cargo sin autorizar por SGRASV).
  if (dimEsNuevoCargoSinAutorizar(concurso)) throw AppError.conflict(DIM_MENSAJE_BLOQUEO_ETAPA_2)

  const nroRonda = (await prisma.dimConcursoDesierto.count({ where: { concursoId: id } })) + 1

  return prisma.$transaction(async (tx) => {
    await tx.dimConcursoDesierto.create({
      data: {
        concursoId: id,
        nroRonda,
        dispoDesierta: body.dispoDesierta,
        fechaDispoDesierta: new Date(body.fechaDispoDesierta),
        sorteoJurado: cph.sorteoJurado,
        disposicion: cph.disposicion,
        fechaInscDesde: cph.fechaInscDesde,
        fechaInscHasta: cph.fechaInscHasta,
        fechaExamen: cph.fechaExamen,
        fechaOrdenMerito: cph.fechaOrdenMerito,
        qInscriptos: cph.qInscriptos,
        eeDesignacion: cph.eeDesignacion,
        cargaDocumentacion: cph.cargaDocumentacion,
        fechaAptoMedico: cph.fechaAptoMedico,
        fechaIte: cph.fechaIte,
        proyectoResolucion: cph.proyectoResolucion,
        resoALaFirma: cph.resoALaFirma,
        resolucionDesignacion: cph.resolucionDesignacion,
        fechaResolucion: cph.fechaResolucion,
        cargoSial: cph.cargoSial,
        observaciones: body.observaciones ?? null,
        registradoPorId: usuarioId,
      },
    })

    // q-desierto = no iniciado, etapa 1 (no es un concurso cancelado).
    await tx.dimConcurso.update({ where: { id }, data: { estado: 'no_iniciado', etapa: 1 } })
    const updated = await tx.dimConcursoCph.update({
      where: { concursoId: id },
      data: {
        suspendido: false,
        dispoDesierta: body.dispoDesierta,
        fechaDispoDesierta: new Date(body.fechaDispoDesierta),
        sorteoJurado: null, disposicion: null,
        fechaInscDesde: null, fechaInscHasta: null,
        fechaExamen: null, fechaOrdenMerito: null,
        qInscriptos: null, eeDesignacion: null,
        cargaDocumentacion: null, fechaAptoMedico: null,
        fechaIte: null, proyectoResolucion: null,
        resoALaFirma: null, resolucionDesignacion: null,
        fechaResolucion: null, cargoSial: null,
        // P2: la ronda nueva arranca limpia (flags de etapas 3 a 5).
        inscripcionCerrada: false, presentadosConfirmados: false, ordenMeritoConfirmado: false,
        fechaCierreInscripcion: null, saltoOmAt: null, saltoOmIntegranteId: null,
        inscriptoReservadoId: null, insalAceptado: null, insalRechazados: [],
        ifacs: null, fechaIfacs: null, insal: null, fechaInsal: null,
        subEstado: 'q-desierto',
      },
    })

    // Recalcular subEstado del cargo dim si hay codigoCargo
    if (concurso.codigoCargo) {
      const cargo = await tx.cargo.findFirst({ where: { codigo: concurso.codigoCargo }, select: { id: true, estado: true } })
      if (cargo) {
        const sub = await recalcularSubEstado(tx, cargo.id, cargo.estado)
        await tx.cargo.update({ where: { id: cargo.id }, data: { subEstado: sub } })
      }
    }

    return updated
  })
}

// ─── DESIGNAR ────────────────────────────────────────────────────────────────
export async function designarDimConcursoCphService(id: string, body: DimDesignarCphBody) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: { cph: true } })
  if (!concurso || concurso.tipo !== 'cph') throw AppError.notFound('Concurso CPH no encontrado')
  if (concurso.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')
  // Mismo bloqueo que el resto de las acciones de etapa 2+ (nuevo cargo sin autorizar por SGRASV).
  if (dimEsNuevoCargoSinAutorizar(concurso)) throw AppError.conflict(DIM_MENSAJE_BLOQUEO_ETAPA_2)

  const persona = await prisma.persona.findUnique({ where: { id: body.personaId } })
  if (!persona) throw AppError.notFound('Persona no encontrada')

  // Si hay codigoCargo, verificar que no haya ocupación activa
  if (concurso.codigoCargo) {
    const cargo = await prisma.cargo.findFirst({ where: { codigo: concurso.codigoCargo } })
    if (cargo) {
      const ocupActiva = await prisma.ocupacion.findFirst({ where: { cargoId: cargo.id, hasta: null } })
      if (ocupActiva) throw AppError.conflict('El cargo ya tiene una ocupación activa')
    }
  }

  return prisma.$transaction(async (tx) => {
    await tx.dimConcurso.update({ where: { id }, data: { estado: 'finalizado' } })
    const updated = await tx.dimConcursoCph.update({
      where: { concursoId: id },
      data: { personaDesignadaId: body.personaId, subEstado: 'n-designado' },
    })
    await crearNotificacion({
      tipo: 'autorizacion_resuelta',
      rolSlug: 'concursales_cph',
      titulo: `Designación registrada — ${concurso.codigoCargo ?? id.slice(0, 8)}`,
      mensaje: `${persona.apellidoNombre} fue designado/a en el concurso ${concurso.codigoCargo ?? id.slice(0, 8)}.`,
      origenTipo: 'dim_concurso', origenId: id,
      origenKey: `designacion_dim_cph:${id}`,
    })
    return updated
  })
}

// ─── ASIGNAR DESIGNADO (sin ocupar cargo) ────────────────────────────────────
export async function asignarDesignadoDimCphService(id: string, body: DimAsignarDesignadoCphBody) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: { cph: true } })
  if (!concurso || concurso.tipo !== 'cph') throw AppError.notFound('Concurso CPH no encontrado')
  const cph = concurso.cph!
  if (dimEsNuevoCargoSinAutorizar(concurso)) throw AppError.conflict(DIM_MENSAJE_BLOQUEO_ETAPA_2)

  const data: Prisma.DimConcursoCphUpdateInput = {}
  if ('refCuil' in body && body.refCuil) {
    data.designadoRefCuil = body.refCuil
    data.designadoRefNombre = body.refNombre
    data.designadoRefIdSialRol = body.idSialRol ?? null
    const persona = await prisma.persona.findUnique({ where: { cuil: body.refCuil } })
    if (persona) data.personaDesignada = { connect: { id: persona.id } }
  } else if ('personaId' in body && body.personaId) {
    const persona = await prisma.persona.findUnique({ where: { id: body.personaId } })
    if (!persona) throw AppError.notFound('Persona no encontrada')
    data.personaDesignada = { connect: { id: body.personaId } }
  }

  const eeConcursoAsig = (concurso as Record<string, unknown>).eeConcurso as string | null ?? null
  const calc = calcDimConcursoCph(toCalcInput({ eeBaja: concurso.eeBaja ?? null, eeConcurso: eeConcursoAsig }, cph))
  data.subEstado = calc.subEstado

  return prisma.dimConcursoCph.update({ where: { concursoId: id }, data })
}
