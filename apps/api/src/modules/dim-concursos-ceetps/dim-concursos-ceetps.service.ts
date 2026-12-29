import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import type {
  DimConcursosCeetpsQuery,
  DimPatchConcursoCeetpsBody,
  DimSuspenderConcursoCeetpsBody,
  DimDeclararDesiertoCeetpsBody,
  DimDesignarCeetpsBody,
} from './dim-concursos-ceetps.schema.js'
import { calcDimConcursoCeetps, type DimConcursoCeetpsCalcInput } from '../../dominio/concursos/dim-concursosCeetps.calc.js'
import {
  dimAutorizacionParaCalc,
  dimDebeSolicitarAperturaNuevoCargo,
  dimEsNuevoCargoSinAutorizar,
  dimExcluirNuevoCargoSinAutorizar,
  dimValidarBloqueoEtapa2,
} from '../../dominio/concursos/dim-autorizacionNuevoCargo.js'
import { crearAutorizacion } from '../../dominio/autorizaciones/permisos.js'
import { autoAprobarConcurso } from '../../dominio/concursos/autoAprobar.js'
import { resolverSlugPorPermiso, usuarioPuedeResolverSgrasv } from '../../dominio/autorizaciones/resolutores.js'
import { crearNotificacion } from '../../dominio/notificaciones/crear.js'
import { cerrarTareasDeConcurso } from '../../dominio/tareas/pendientes.js'
import { notificarSgrasvYHijos } from '../../dominio/notificaciones/notificarSgrasv.js'

// ─── Include base ─────────────────────────────────────────────────────────────
import { cargoDeSuspendidoANoVigenteTx, rechazarCamposDeEtapa1, CAMPOS_ETAPA1_CEETPS } from '../../dominio/concursos/etapa1.service.js'

const includeCeetps = {
  efectorRel: { select: { sigla: true, nombre: true } },
  ceetps: {
    include: {
      puestoCargoSolicitado: true,
      personaDesignada:      true,
      miembrosJurado:        { orderBy: [{ rol: 'asc' as const }, { orden: 'asc' as const }] },
      ordenesMerito:         { include: { integrantes: { orderBy: { posicion: 'asc' as const } } } },
    },
  },
  desiertos: { orderBy: { nroRonda: 'asc' as const } },
  etiquetas:  { include: { etiqueta: true } },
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

// ─── Construir CalcInput desde DimConcurso + DimConcursoCeetps ────────────────
function toCalcInput(
  padre: { eeBaja: string | null; eeConcurso: string | null } | null,
  ceetps: Partial<DimConcursoCeetpsCalcInput>,
): DimConcursoCeetpsCalcInput {
  return {
    suspendido:            ceetps.suspendido            ?? false,
    eeBaja:                padre?.eeBaja                ?? null,
    eeConcurso:            padre?.eeConcurso            ?? null,
    fechaBaja:             ceetps.fechaBaja             ?? null,
    ifAutorizacion:        ceetps.ifAutorizacion        ?? null,
    fechaAutorizacion:     ceetps.fechaAutorizacion     ?? null,
    dispoLlamado:          ceetps.dispoLlamado          ?? null,
    fechaInscDesde:        ceetps.fechaInscDesde        ?? null,
    fechaInscHasta:        ceetps.fechaInscHasta        ?? null,
    inscripcionCerrada:    ceetps.inscripcionCerrada    ?? false,
    ordenMeritoConfirmado: ceetps.ordenMeritoConfirmado ?? false,
    fechaExamen:           ceetps.fechaExamen           ?? null,
    fechaOrdenMerito:      ceetps.fechaOrdenMerito      ?? null,
    fechaIfacs:            ceetps.fechaIfacs            ?? null,
    fechaInsal:            ceetps.fechaInsal            ?? null,
    expedienteDesignacion: ceetps.expedienteDesignacion ?? null,
    dispoDesignacion:      ceetps.dispoDesignacion      ?? null,
    resolucionDesignacion: ceetps.resolucionDesignacion ?? null,
    altaSial:              ceetps.altaSial              ?? null,
    dispoDesierta:         ceetps.dispoDesierta         ?? null,
    fechaDispoDesierta:    ceetps.fechaDispoDesierta    ?? null,
  }
}

const CAMPOS_FECHA_CEETPS = new Set<keyof DimPatchConcursoCeetpsBody>([
  'fechaBaja', 'fechaCaratulacion', 'fechaAutorizacion',
  'fechaInscDesde', 'fechaInscHasta', 'fechaExamen', 'fechaOrdenMerito',
  'fechaIfacs', 'fechaInsal', 'fechaProyectoDispo', 'fechaDispoDesierta',
])

// ─── LIST ─────────────────────────────────────────────────────────────────────
export async function listDimConcursosCeetpsService(
  query: DimConcursosCeetpsQuery,
  opts: { soloEtapa1Superada?: boolean } = {},
) {
  const {
    page, limit, efector, efectorIds, estado, subEstado,
    suspendido, pendienteAutorizacion, search, especialidad, puesto,
    etiquetaIds, personaOm, ordenarPor, orden,
    fechaBajaDesde, fechaBajaHasta, fechaEeConcursoDesde, fechaEeConcursoHasta,
  } = query
  const offset = (page - 1) * limit

  let searchIds: string[] | undefined
  if (search) {
    const like = `%${search}%`
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT DISTINCT dc.id
      FROM dim_concurso dc
      LEFT JOIN dim_concurso_ceetps ceetps ON ceetps.concurso_id = dc.id
      WHERE unaccent(dc.efector)                                    ILIKE unaccent(${like})
         OR unaccent(dc.literal_puesto)                             ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.especialidad,''))                  ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.codigo_cargo,''))                  ILIKE unaccent(${like})
         OR unaccent(coalesce(ceetps.expediente_designacion,''))    ILIKE unaccent(${like})
         OR unaccent(coalesce(ceetps.resolucion_designacion,''))    ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.ee_baja,''))                       ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.ee_concurso,''))                   ILIKE unaccent(${like})
    `)
    searchIds = rows.map((r) => r.id)
  }

  let especialidadIds: string[] | undefined
  if (especialidad) {
    const like = `%${especialidad}%`
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT DISTINCT dc.id FROM dim_concurso dc
      WHERE unaccent(coalesce(dc.especialidad,'')) ILIKE unaccent(${like})
    `)
    especialidadIds = rows.map((r) => r.id)
  }

  let puestoIds: string[] | undefined
  if (puesto) {
    const like = `%${puesto}%`
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT DISTINCT dc.id FROM dim_concurso dc
      LEFT JOIN dim_concurso_ceetps ceetps ON ceetps.concurso_id = dc.id
      WHERE unaccent(coalesce(ceetps.puesto_solicitado,'')) ILIKE unaccent(${like})
         OR unaccent(coalesce(dc.literal_puesto,''))        ILIKE unaccent(${like})
    `)
    puestoIds = rows.map((r) => r.id)
  }

  const idFilters = [searchIds, especialidadIds, puestoIds].filter((x): x is string[] => x !== undefined)
  let idIn: string[] | undefined
  if (idFilters.length > 0) {
    idIn = idFilters.reduce((acc, cur) => acc.filter((id) => cur.includes(id)))
  }

  const estadoWhere: Prisma.DimConcursoWhereInput =
    estado === 'suspendido'
      ? { ceetps: { is: { suspendido: true } } }
      : estado
        ? { estado, ceetps: { is: { suspendido: false } } }
        : {}

  const rangoFechaBaja = fechaBajaDesde || fechaBajaHasta
    ? {
        ...(fechaBajaDesde && { gte: new Date(`${fechaBajaDesde}T00:00:00.000`) }),
        ...(fechaBajaHasta && { lte: new Date(`${fechaBajaHasta}T23:59:59.999`) }),
      }
    : undefined

  void fechaEeConcursoDesde; void fechaEeConcursoHasta

  const where: Prisma.DimConcursoWhereInput = {
    tipo: 'ceetps',
    ...(efectorIds?.length ? { efector: { in: efectorIds } } : efector ? { efector } : {}),
    ...estadoWhere,
    ...(subEstado && { ceetps: { is: { subEstado } } }),
    ...(suspendido !== undefined && { ceetps: { is: { suspendido } } }),
    ...(pendienteAutorizacion !== undefined && { ceetps: { is: { pendienteAutorizacion } } }),
    ...(idIn !== undefined && { id: { in: idIn } }),
    ...(etiquetaIds?.length && { etiquetas: { some: { etiquetaId: { in: etiquetaIds } } } }),
    ...(personaOm === true && { ceetps: { is: { personaDesignadaId: { not: null } } } }),
    ...(personaOm === false && { ceetps: { is: { personaDesignadaId: null } } }),
    ...(rangoFechaBaja && { ceetps: { is: { fechaBaja: rangoFechaBaja } } }),
    // dim_concurso no guarda la fecha del EE de concurso (ee_concurso es texto): el filtro por fecha no aplica.
  }

  if (opts.soloEtapa1Superada) {
    const previo = where.AND === undefined ? [] : Array.isArray(where.AND) ? where.AND : [where.AND]
    where.AND = [...previo, dimExcluirNuevoCargoSinAutorizar()]
  }

  const campoOrden = ordenarPor === 'fecha_baja' ? 'fechaBaja' : 'createdAt'
  const orderBy: Prisma.DimConcursoOrderByWithRelationInput[] =
    campoOrden === 'fechaBaja'
      ? [{ ceetps: { fechaBaja: { sort: orden, nulls: 'last' } } }, { createdAt: 'desc' }]
      : [{ createdAt: orden }]

  const [total, data] = await Promise.all([
    prisma.dimConcurso.count({ where }),
    prisma.dimConcurso.findMany({ where, include: includeCeetps, orderBy, skip: offset, take: limit }),
  ])

  return {
    data: data.map(flatEtiquetas),
    meta: { total, page, limit, pages: Math.ceil(total / limit) },
  }
}

// ─── GET BY ID ────────────────────────────────────────────────────────────────
export async function getDimConcursoCeetpsByIdService(id: string) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: includeCeetps })
  if (!concurso || concurso.tipo !== 'ceetps') throw AppError.notFound('Concurso CEETPS no encontrado')

  const [autorizacionPendiente, rechazada] = await Promise.all([
    prisma.dimAutorizacion.findFirst({
      where: { referenciaId: id, tipo: 'concurso_ceetps', estado: 'pendiente' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, resolverPorRolSlug: true, createdAt: true },
    }),
    prisma.dimAutorizacion.findFirst({
      where: { referenciaId: id, tipo: 'concurso_ceetps', estado: 'rechazada' },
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

// ─── PATCH ────────────────────────────────────────────────────────────────────
export async function patchDimConcursoCeetpsService(id: string, body: DimPatchConcursoCeetpsBody, usuarioId: string) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: includeCeetps })
  if (!concurso || concurso.tipo !== 'ceetps') throw AppError.notFound('Concurso CEETPS no encontrado')
  const ceetps = concurso.ceetps
  if (!ceetps) throw AppError.notFound('Datos CEETPS no encontrados')

  // Reutilizamos la misma lógica de bloqueo de etapa 2 para nuevo_cargo
  dimValidarBloqueoEtapa2({ motivoOrigen: concurso.motivoOrigen, eeCreacion: concurso.eeCreacion }, body as Parameters<typeof dimValidarBloqueoEtapa2>[1])

  const eeConcursoAnterior = (concurso as Record<string, unknown>).eeConcurso as string | null ?? null
  const eeConcursoCargadoPorPrimeraVez = !eeConcursoAnterior && !!body.eeConcurso
  const eeConcursoModificado = !!eeConcursoAnterior && body.eeConcurso !== undefined && body.eeConcurso !== eeConcursoAnterior
  const camposProtegidos: (keyof DimPatchConcursoCeetpsBody)[] = ['puestoSolicitado', 'puestoCargoSolicitadoId']
  const tieneCambioProtegido = !ceetps.pendienteAutorizacion && (eeConcursoModificado || camposProtegidos.some((k) => body[k] !== undefined))

  const eeConcursoResuelto = body.eeConcurso !== undefined ? body.eeConcurso : eeConcursoAnterior
  const tocaEtapa1 = body.eeConcurso !== undefined || body.ifAutorizacion !== undefined
  const concursoBase = { motivoOrigen: concurso.motivoOrigen, eeCreacion: concurso.eeCreacion }

  const solicitaAutorizacionApertura = dimEsNuevoCargoSinAutorizar(concursoBase)
    ? dimDebeSolicitarAperturaNuevoCargo({
        concurso: concursoBase,
        eeConcurso: eeConcursoResuelto,
        tocaEtapa1,
        pendienteAutorizacion: ceetps.pendienteAutorizacion,
        requiereAutorizacionDoble: false,
        tieneCambioProtegido,
      })
    : !tieneCambioProtegido && !ceetps.pendienteAutorizacion && eeConcursoCargadoPorPrimeraVez

  const autoAprobar =
    solicitaAutorizacionApertura &&
    dimEsNuevoCargoSinAutorizar(concursoBase) &&
    (await usuarioPuedeResolverSgrasv(prisma, usuarioId))

  // Patch del padre
  const patchPadre: Prisma.DimConcursoUpdateInput = {}
  if (body.eeBaja !== undefined) patchPadre.eeBaja = body.eeBaja
  if (body.eeCreacion !== undefined) patchPadre.eeCreacion = body.eeCreacion
  if (body.eeConcurso !== undefined) (patchPadre as Record<string, unknown>).eeConcurso = body.eeConcurso
  if (autoAprobar) (patchPadre as Record<string, unknown>).eeCreacion = concurso.eeCreacion ?? new Date().toISOString().slice(0, 10)

  // Patch del hijo
  const patchCeetps: Prisma.DimConcursoCeetpsUpdateInput = {}
  const skipKeys = new Set(['eeBaja', 'eeCreacion', 'eeConcurso'])
  for (const [key, value] of Object.entries(body) as [keyof DimPatchConcursoCeetpsBody, unknown][]) {
    if (value === undefined || skipKeys.has(key)) continue
    if (key === 'puestoCargoSolicitadoId') {
      patchCeetps.puestoCargoSolicitado = value ? { connect: { id: value as string } } : { disconnect: true }
      continue
    }
    if (key === 'personaDesignadaId') {
      patchCeetps.personaDesignada = value ? { connect: { id: value as string } } : { disconnect: true }
      continue
    }
    const isFecha = CAMPOS_FECHA_CEETPS.has(key)
    ;(patchCeetps as Record<string, unknown>)[key] = isFecha && typeof value === 'string' ? new Date(value) : value
  }

  if (tieneCambioProtegido || solicitaAutorizacionApertura) patchCeetps.pendienteAutorizacion = true
  else if (!body.pendienteAutorizacion) patchCeetps.pendienteAutorizacion = false

  // Recalcular estado
  const eeConcursoActual = (concurso as Record<string, unknown>).eeConcurso as string | null ?? null
  const padreResuelto = { eeBaja: body.eeBaja ?? concurso.eeBaja ?? null, eeConcurso: body.eeConcurso !== undefined ? body.eeConcurso : eeConcursoActual }
  const ceetpsResuelto = { ...ceetps, ...(patchCeetps as object) }
  const calc = calcDimConcursoCeetps({
    ...toCalcInput(padreResuelto, ceetpsResuelto as Parameters<typeof toCalcInput>[1]),
    autorizacionNuevoCargo: dimAutorizacionParaCalc(concursoBase, {
      pendiente: ceetps.pendienteAutorizacion || (tieneCambioProtegido || solicitaAutorizacionApertura),
      autoAprobar,
    }),
  })

  patchCeetps.subEstado = calc.subEstado
  patchPadre.estado = calc.estado === 'no_iniciado' ? 'no_iniciado'
    : calc.estado === 'autorizado' ? 'autorizado'
    : calc.estado === 'activo' ? 'activo'
    : calc.estado === 'finalizado' ? 'finalizado'
    : 'suspendido'

  const updated = autoAprobar
    ? await prisma.$transaction(async (tx) => {
        await tx.dimConcurso.update({ where: { id }, data: patchPadre })
        const r = await tx.dimConcursoCeetps.update({ where: { concursoId: id }, data: patchCeetps })
        await cerrarTareasDeConcurso(tx as typeof prisma, id)
        await autoAprobarConcurso(tx, { tipo: 'concurso_ceetps', referenciaId: id, concursoId: id, usuarioId })
        await notificarSgrasvYHijos({
          tipo: 'autorizacion_pendiente',
          titulo: `Concurso CEETPS autorizado automáticamente — ${concurso.codigoCargo ?? id.slice(0, 8)}`,
          mensaje: `El concurso ${concurso.codigoCargo ?? id.slice(0, 8)} fue autorizado automáticamente.`,
          origenTipo: 'dim_concurso', origenId: id,
          origenKey: `autorizacion_automatica:${id}`,
        }, tx)
        return r
      })
    : await prisma.$transaction(async (tx) => {
        if (Object.keys(patchPadre).length) await tx.dimConcurso.update({ where: { id }, data: patchPadre })
        return tx.dimConcursoCeetps.update({ where: { concursoId: id }, data: patchCeetps })
      })

  if (!autoAprobar && (tieneCambioProtegido || solicitaAutorizacionApertura)) {
    await prisma.$transaction(async (tx) => {
      await cerrarTareasDeConcurso(tx as typeof prisma, id)
      const pendiente = await tx.dimAutorizacion.findFirst({ where: { referenciaId: id, tipo: 'concurso_ceetps', estado: 'pendiente' } })
      if (!pendiente) {
        const slug = await resolverSlugPorPermiso(tx, 'autorizaciones', 'resolver_sgrasv')
        await crearAutorizacion(tx as typeof prisma, { tipo: 'concurso_ceetps', referenciaId: id, referenciaTipo: 'dim_concurso', solicitadoPorId: usuarioId, resolverPorRolSlug: slug })
      }
    })
  } else if (!autoAprobar && eeConcursoCargadoPorPrimeraVez) {
    await crearNotificacion({
      tipo: 'autorizacion_pendiente',
      rolSlug: 'concursales_ceetps',
      titulo: `Nuevo expediente de concurso CEETPS — ${concurso.codigoCargo ?? id.slice(0, 8)}`,
      mensaje: `Se cargó el expediente ${body.eeConcurso} para el concurso ${concurso.codigoCargo ?? id.slice(0, 8)}.`,
      origenTipo: 'dim_concurso', origenId: id,
      origenKey: `ee_concurso_cargado:${id}`,
    })
  }

  return updated
}

// ─── SUSPENDER ────────────────────────────────────────────────────────────────
export async function suspenderDimConcursoCeetpsService(id: string, body: DimSuspenderConcursoCeetpsBody) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: { ceetps: true } })
  if (!concurso || concurso.tipo !== 'ceetps') throw AppError.notFound('Concurso CEETPS no encontrado')
  const ceetps = concurso.ceetps!
  if (concurso.estado === 'finalizado') throw AppError.conflict('No se puede modificar un concurso finalizado')
  if (ceetps.suspendido === body.suspendido) throw AppError.conflict(body.suspendido ? 'El concurso ya está suspendido' : 'El concurso no está suspendido')

  const eeConcurso = (concurso as Record<string, unknown>).eeConcurso as string | null ?? null
  const calc = calcDimConcursoCeetps(toCalcInput({ eeBaja: concurso.eeBaja ?? null, eeConcurso }, { ...ceetps, suspendido: body.suspendido }))
  const estadoDim = calc.estado === 'finalizado' ? 'finalizado'
    : calc.estado === 'suspendido' ? 'suspendido'
    : calc.estado === 'autorizado' ? 'autorizado'
    : calc.estado === 'activo' ? 'activo'
    : 'no_iniciado'

  return prisma.$transaction(async (tx) => {
    await tx.dimConcurso.update({ where: { id }, data: { estado: estadoDim } })
    // p-suspendido = concurso cancelado: su cargo vacante pasa a No vigente.
    if (body.suspendido) await cargoDeSuspendidoANoVigenteTx(tx, concurso.codigoCargo)
    return tx.dimConcursoCeetps.update({
      where: { concursoId: id },
      data: { suspendido: body.suspendido, ...(body.observaciones !== undefined && { observaciones: body.observaciones }), subEstado: calc.subEstado },
    })
  })
}

// ─── DECLARAR DESIERTO ────────────────────────────────────────────────────────
export async function declararDesiertoDimCeetpsService(id: string, body: DimDeclararDesiertoCeetpsBody, usuarioId: string) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: { ceetps: true } })
  if (!concurso || concurso.tipo !== 'ceetps') throw AppError.notFound('Concurso CEETPS no encontrado')
  if (concurso.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')

  const nroRonda = (await prisma.dimConcursoDesierto.count({ where: { concursoId: id } })) + 1

  return prisma.$transaction(async (tx) => {
    await tx.dimConcursoDesierto.create({
      data: {
        concursoId: id,
        nroRonda,
        dispoDesierta: body.dispoDesierta,
        fechaDispoDesierta: new Date(body.fechaDispoDesierta),
        observaciones: body.observaciones ?? null,
        registradoPorId: usuarioId,
      },
    })

    // k-desierto = no iniciado, etapa 1 (no es un concurso cancelado).
    await tx.dimConcurso.update({ where: { id }, data: { estado: 'no_iniciado', etapa: 1 } })
    return tx.dimConcursoCeetps.update({
      where: { concursoId: id },
      data: {
        suspendido: false,
        dispoDesierta: body.dispoDesierta,
        fechaDispoDesierta: new Date(body.fechaDispoDesierta),
        subEstado: 'k-desierto',
      },
    })
  })
}

// ─── DESIGNAR ─────────────────────────────────────────────────────────────────
export async function designarDimConcursoCeetpsService(id: string, body: DimDesignarCeetpsBody) {
  const concurso = await prisma.dimConcurso.findUnique({ where: { id }, include: { ceetps: true } })
  if (!concurso || concurso.tipo !== 'ceetps') throw AppError.notFound('Concurso CEETPS no encontrado')
  if (concurso.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')

  const persona = await prisma.persona.findUnique({ where: { id: body.personaId } })
  if (!persona) throw AppError.notFound('Persona no encontrada')

  return prisma.$transaction(async (tx) => {
    await tx.dimConcurso.update({ where: { id }, data: { estado: 'finalizado' } })
    const updated = await tx.dimConcursoCeetps.update({
      where: { concursoId: id },
      data: { personaDesignadaId: body.personaId, subEstado: 'i-designado' },
    })
    await crearNotificacion({
      tipo: 'autorizacion_resuelta',
      rolSlug: 'concursales_ceetps',
      titulo: `Designación registrada — ${concurso.codigoCargo ?? id.slice(0, 8)}`,
      mensaje: `${persona.apellidoNombre} fue designado/a en el concurso ${concurso.codigoCargo ?? id.slice(0, 8)}.`,
      origenTipo: 'dim_concurso', origenId: id,
      origenKey: `designacion_dim_ceetps:${id}`,
    })
    return updated
  })
}
