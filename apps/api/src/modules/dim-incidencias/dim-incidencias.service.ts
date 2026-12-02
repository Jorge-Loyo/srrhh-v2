import { Prisma, type TipoConcurso } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { detectarTipo } from '../carga-semanal/carga-semanal.schema.js'
import type { DimIncidenciasQuery, DimConcursosQuery, PaginadoQuery } from './dim-incidencias.schema.js'

// ─── Puente baja → concurso dim_* ────────────────────────────────────────────
// `dim_concurso` guarda el puesto y la especialidad por id (tipoCargoid / especialidadId),
// no como texto. Se resuelven por nombre dentro de la carrera.
type Db = Prisma.TransactionClient | typeof prisma

export async function resolverTipoCargoEspecialidad(
  db: Db,
  codigoRegistro: string,
  literalPuesto?: string | null,
  especialidad?: string | null,
): Promise<{ tipoCargoid: number | null; especialidadId: number | null }> {
  const nombre = literalPuesto?.trim()
  if (!nombre) return { tipoCargoid: null, especialidadId: null }
  const tipo = await db.dimTiposCargos.findFirst({
    where:  { codigoRegistro, nombre: { equals: nombre, mode: 'insensitive' } },
    select: { id: true },
  })
  if (!tipo) return { tipoCargoid: null, especialidadId: null }
  const esp = especialidad?.trim()
    ? await db.dimEspecialidades.findFirst({
        where:  { tipoCargoid: tipo.id, nombre: { equals: especialidad.trim(), mode: 'insensitive' } },
        select: { id: true },
      })
    : null
  return { tipoCargoid: tipo.id, especialidadId: esp?.id ?? null }
}

/**
 * B-17: al registrar una baja que genera concurso, el flujo legacy crea `concursos` pero nada
 * en `dim_concurso`, así que el concurso no aparecía en la pestaña Concurso (modelo dim_*).
 * Crea el DimConcurso (+ hijo CPH/CEETPS según `dim_gestionables`) en la misma transacción.
 * Devuelve null si la carrera no es gestionable o si ya hay un concurso abierto del cargo.
 */
interface DatosConcursoDesdeBaja {
  cargoId: string
  cargoCodigo: string | null
  codigoRegistroId: string | null
  hospitalSigla: string
  eeBaja?: string | null
  fechaBaja?: Date | null
  especialidad?: string | null
  literalPuesto?: string | null
  observaciones?: string | null
  /** 'baja' (default) o 'nuevo_cargo' para altas aprobadas */
  motivoOrigen?: string
}

/** Carrera efectiva (CR 22 → 37) y tipo de concurso de un CR; null si no es gestionable. */
async function resolverCarreraGestionable(tx: Prisma.TransactionClient, codigoRegistroId: string | null) {
  if (!codigoRegistroId) return null
  const cr = await tx.codigoRegistro.findUnique({ where: { id: codigoRegistroId }, select: { codigo: true } })
  if (!cr) return null
  const codigoRegistro = cr.codigo === '22' ? '37' : cr.codigo // CR 22 es duplicado del 37
  const gestionable = await tx.dimGestionables.findUnique({ where: { codigoRegistro } })
  if (!gestionable?.tipoConcurso) return null
  return { codigoRegistro, tipo: gestionable.tipoConcurso.toLowerCase() as TipoConcurso }
}

const ESTADOS_CONCURSO_ABIERTO = ['no_iniciado', 'activo', 'suspendido'] as const

/**
 * Versión por lote de `crearDimConcursoDesdeBaja` para altas aprobadas con N cargos: resuelve carrera,
 * tipo, cargos gemelos y concursos abiertos UNA vez y escribe en 2 consultas (padre + hijos), sin importar N.
 * Llamar la versión individual por cada cargo hacía ~8 idas y vueltas por cargo dentro de la transacción
 * (el N+1 que ya produjo "Transaction not found" contra Neon). Devuelve la cantidad de concursos creados.
 */
export async function crearDimConcursosParaCargosTx(
  tx: Prisma.TransactionClient,
  cargos: { cargoId: string; cargoCodigo: string | null }[],
  datos: Omit<DatosConcursoDesdeBaja, 'cargoId' | 'cargoCodigo'>,
): Promise<number> {
  if (cargos.length === 0) return 0
  const carrera = await resolverCarreraGestionable(tx, datos.codigoRegistroId)
  if (!carrera) return 0
  const { codigoRegistro, tipo } = carrera

  const codigos = cargos.map((c) => c.cargoCodigo).filter((c): c is string => !!c)
  const gemelos = await tx.dimCargos.findMany({
    where: { OR: [{ cargoIdSistema: { in: cargos.map((c) => c.cargoId) } }, ...(codigos.length ? [{ codigoCargo: { in: codigos } }] : [])] },
    select: { cargoIdSistema: true, codigoCargo: true, tipoCargoid: true, especialidadId: true },
  })
  const gemeloDe = (c: { cargoId: string; cargoCodigo: string | null }) =>
    gemelos.find((g) => g.cargoIdSistema === c.cargoId) ?? (c.cargoCodigo ? gemelos.find((g) => g.codigoCargo === c.cargoCodigo) : undefined)

  const codigosCargo = cargos.map((c) => gemeloDe(c)?.codigoCargo ?? c.cargoCodigo).filter((c): c is string => !!c)
  const abiertos = new Set(
    codigosCargo.length
      ? (await tx.dimConcurso.findMany({
          where: { codigoCargo: { in: codigosCargo }, estado: { in: [...ESTADOS_CONCURSO_ABIERTO] } },
          select: { codigoCargo: true },
        })).map((a) => a.codigoCargo)
      : [],
  )

  // Puesto/especialidad por nombre: solo se resuelven (una vez) si algún cargo no tiene gemelo con tipo.
  let idsPorNombre: { tipoCargoid: number | null; especialidadId: number | null } | null = null
  const filas: Prisma.DimConcursoCreateManyInput[] = []
  const yaEnLote = new Set<string>()
  for (const c of cargos) {
    const gemelo = gemeloDe(c)
    const codigoCargo = gemelo?.codigoCargo ?? c.cargoCodigo ?? null
    if (codigoCargo) {
      if (abiertos.has(codigoCargo) || yaEnLote.has(codigoCargo)) continue
      yaEnLote.add(codigoCargo)
    }
    if (!gemelo?.tipoCargoid && !idsPorNombre) {
      idsPorNombre = await resolverTipoCargoEspecialidad(tx, codigoRegistro, datos.literalPuesto, datos.especialidad)
    }
    const ids = gemelo?.tipoCargoid ? { tipoCargoid: gemelo.tipoCargoid, especialidadId: gemelo.especialidadId } : idsPorNombre!
    filas.push({
      tipo,
      motivoOrigen:   datos.motivoOrigen ?? 'baja',
      efector:        datos.hospitalSigla,
      codigoRegistro,
      tipoCargoid:    ids.tipoCargoid,
      especialidadId: ids.especialidadId,
      codigoCargo,
      eeBaja:         datos.eeBaja ?? null,
      observaciones:  datos.observaciones ?? null,
      estado:         'no_iniciado',
    })
  }
  if (filas.length === 0) return 0

  const creados = await tx.dimConcurso.createManyAndReturn({ data: filas, select: { id: true } })
  const hijos = creados.map((r) => ({ concursoId: r.id, fechaBaja: datos.fechaBaja ?? null }))
  if (tipo === 'cph') await tx.dimConcursoCph.createMany({ data: hijos })
  else await tx.dimConcursoCeetps.createMany({ data: hijos })
  return creados.length
}

export async function crearDimConcursoDesdeBaja(tx: Prisma.TransactionClient, datos: DatosConcursoDesdeBaja) {
  const carrera = await resolverCarreraGestionable(tx, datos.codigoRegistroId)
  if (!carrera) return null
  const { codigoRegistro, tipo } = carrera

  // Cargo gemelo en dim_cargos (puente por cargo_id_sistema o por código)
  const gemelo = await tx.dimCargos.findFirst({
    where: { OR: [{ cargoIdSistema: datos.cargoId }, ...(datos.cargoCodigo ? [{ codigoCargo: datos.cargoCodigo }] : [])] },
    select: { codigoCargo: true, tipoCargoid: true, especialidadId: true },
  })
  const codigoCargo = gemelo?.codigoCargo ?? datos.cargoCodigo ?? null

  if (codigoCargo) {
    const abierto = await tx.dimConcurso.findFirst({
      where: { codigoCargo, estado: { in: ['no_iniciado', 'activo', 'suspendido'] } },
      select: { id: true },
    })
    if (abierto) return null
  }

  const ids = gemelo?.tipoCargoid
    ? { tipoCargoid: gemelo.tipoCargoid, especialidadId: gemelo.especialidadId }
    : await resolverTipoCargoEspecialidad(tx, codigoRegistro, datos.literalPuesto, datos.especialidad)

  const concurso = await tx.dimConcurso.create({
    data: {
      tipo,
      motivoOrigen:   datos.motivoOrigen ?? 'baja',
      efector:        datos.hospitalSigla,
      codigoRegistro,
      tipoCargoid:    ids.tipoCargoid,
      especialidadId: ids.especialidadId,
      codigoCargo,
      eeBaja:         datos.eeBaja ?? null,
      observaciones:  datos.observaciones ?? null,
      estado:         'no_iniciado',
    },
  })
  if (tipo === 'cph') await tx.dimConcursoCph.create({ data: { concursoId: concurso.id, fechaBaja: datos.fechaBaja ?? null } })
  else await tx.dimConcursoCeetps.create({ data: { concursoId: concurso.id, fechaBaja: datos.fechaBaja ?? null } })
  return concurso
}

// ─── Incidencias ─────────────────────────────────────────────────────────────

export async function listDimIncidenciasService(q: DimIncidenciasQuery) {
  const where = {
    ...(q.tipo   && { tipo:   q.tipo }),
    ...(q.estado && { estado: q.estado }),
    ...(q.efector        && { efector:        q.efector }),
    ...(q.codigoRegistro && { codigoRegistro: q.codigoRegistro }),
  }

  const [rows, total] = await Promise.all([
    prisma.dimIncidencia.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip:  (q.page - 1) * q.limit,
      take:  q.limit,
      include: {
        efectorRel: { select: { nombre: true } },
        sesion:     { select: { fechaArchivo: true } },
        concurso:   { select: { id: true, tipo: true, estado: true } },
      },
    }),
    prisma.dimIncidencia.count({ where }),
  ])

  return { rows, total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit) }
}

export async function iniciarConcursoService(
  incidenciaId: string,
  usuarioId?: string,
  observaciones?: string,
) {
  const inc = await prisma.dimIncidencia.findUnique({ where: { id: incidenciaId } })
  if (!inc) throw AppError.notFound('Incidencia no encontrada')
  if (inc.estado !== 'pendiente') throw AppError.badRequest('La incidencia no está pendiente')
  if (inc.concursoId) throw AppError.badRequest('La incidencia ya tiene un concurso asociado')

  // Determinar tipo de concurso desde dim_gestionables
  const gestionable = await prisma.dimGestionables.findUnique({
    where: { codigoRegistro: inc.codigoRegistro },
  })
  if (!gestionable?.tipoConcurso) {
    throw AppError.badRequest(`La carrera ${inc.codigoRegistro} no tiene tipo de concurso definido`)
  }

  const tipo = gestionable.tipoConcurso.toLowerCase() as TipoConcurso

  const concurso = await prisma.$transaction(async (tx) => {
    // ── Crear DimConcurso + hijo dim_* ──────────────────────────────────────
    // dim_concurso guarda puesto y especialidad por id (el esquema ya no tiene los textos)
    const ids = await resolverTipoCargoEspecialidad(tx, inc.codigoRegistro, inc.literalPuesto, inc.especialidad)
    const c = await tx.dimConcurso.create({
      data: {
        tipo,
        motivoOrigen: inc.tipo,
        efector:        inc.efector,
        codigoRegistro: inc.codigoRegistro,
        tipoCargoid:    ids.tipoCargoid,
        especialidadId: ids.especialidadId,
        codigoCargo:    inc.codigoCargo,
        observaciones,
        estado: 'no_iniciado',
      },
    })

    if (tipo === 'cph') {
      await tx.dimConcursoCph.create({ data: { concursoId: c.id } })
    } else {
      await tx.dimConcursoCeetps.create({ data: { concursoId: c.id } })
    }

    // ── Vincular incidencia → concurso y marcar resuelta ────────────────────
    await tx.dimIncidencia.update({
      where: { id: incidenciaId },
      data:  { estado: 'resuelta', concursoId: c.id },
    })

    return c
  })

  return concurso
}

export async function descartarIncidenciaService(incidenciaId: string, motivo?: string) {
  const inc = await prisma.dimIncidencia.findUnique({ where: { id: incidenciaId } })
  if (!inc) throw AppError.notFound('Incidencia no encontrada')
  if (inc.estado !== 'pendiente') throw AppError.badRequest('La incidencia no está pendiente')

  return prisma.dimIncidencia.update({
    where: { id: incidenciaId },
    data:  { estado: 'descartada', resolucion: motivo ?? null },
  })
}

export async function getDimIncidenciaContextoService(incidenciaId: string) {
  const inc = await prisma.dimIncidencia.findUnique({ where: { id: incidenciaId } })
  if (!inc) throw AppError.notFound('Incidencia no encontrada')

  const [puesto, persona, actividad, arbol, pou, cargo, diffs] = await Promise.all([
    inc.idSialRol
      ? prisma.dimPuestos.findUnique({ where: { idSialRol: inc.idSialRol } })
      : null,
    inc.cuil
      ? prisma.dimPersonas.findUnique({ where: { cuil: inc.cuil } })
      : null,
    inc.idSialRol
      ? prisma.dimActividadHechos.findMany({
          where:   { idSialRol: inc.idSialRol },
          orderBy: { fechaDesde: 'desc' },
          take: 10,
        })
      : [],
    prisma.dimOrganigrama.findFirst({ where: { sigla: inc.efector } }),
    prisma.dimPouOcupacion.findFirst({
      where: { sigla: inc.efector, perfil: inc.literalPuesto },
    }),
    inc.codigoCargo
      ? prisma.dimCargos.findUnique({ where: { codigoCargo: inc.codigoCargo } })
      : prisma.dimCargos.findFirst({
          where: {
            efector:        inc.efector,
            codigoRegistro: inc.codigoRegistro,
            estado:         'validacion_vacante',
            literalPuestoLegacy: { contains: inc.literalPuesto.split(' ')[0], mode: 'insensitive' },
          },
        }),
    inc.idSialRol
      ? prisma.dimCargaDiff.findMany({
          where:   { sesionId: inc.sesionId, clave: inc.idSialRol },
          orderBy: { id: 'asc' },
        })
      : [],
  ])

  return { inc, puesto, persona, actividad, arbol, pou, cargo, diffs }
}

// ─── Análisis de carga ───────────────────────────────────────────────────────

export async function getAnalisisCargaService(sesionId?: string) {
  // Sesión: la indicada o la última completada
  const sesion = sesionId
    ? await prisma.dimCargaSesion.findUnique({ where: { id: sesionId } })
    : await prisma.dimCargaSesion.findFirst({
        where:   { estado: 'completado' },
        orderBy: { createdAt: 'desc' },
      })
  if (!sesion) throw AppError.notFound('Sin sesiones completadas')

  const sid = sesion.id

  const [sesiones, incidencias, puestosModificados, puestosEliminados, actividadCerrada, personasNuevas, cargosVV] = await Promise.all([
    // selector: todas las sesiones completadas
    prisma.dimCargaSesion.findMany({
      where:   { estado: 'completado' },
      orderBy: { createdAt: 'desc' },
      select:  { id: true, tipo: true, fechaArchivo: true, createdAt: true, informe: true },
    }),
    // incidencias pendientes acumuladas (todas las sesiones)
    prisma.dimIncidencia.findMany({
      where:   { estado: 'pendiente' },
      orderBy: { createdAt: 'desc' },
      include: { efectorRel: { select: { nombre: true } }, sesion: { select: { fechaArchivo: true } }, concurso: { select: { id: true, tipo: true, estado: true } } },
    }),
    // puestos con cambios en la sesión seleccionada
    prisma.dimCargaDiff.findMany({
      where:   { sesionId: sid, tablaAfectada: 'dim_puestos', tipoDiff: 'modificado' },
      orderBy: { id: 'asc' },
    }),
    // puestos eliminados del padrón en la sesión seleccionada
    prisma.dimCargaDiff.findMany({
      where:   { sesionId: sid, tablaAfectada: 'dim_puestos', tipoDiff: 'eliminado' },
    }),
    // actividades cerradas en la sesión seleccionada
    prisma.dimCargaDiff.findMany({
      where:   { sesionId: sid, tablaAfectada: 'dim_actividad_hechos', tipoDiff: 'eliminado' },
    }),
    // personas nuevas en la sesión seleccionada
    prisma.dimCargaDiff.findMany({
      where:   { sesionId: sid, tablaAfectada: 'dim_personas', tipoDiff: 'nuevo' },
    }),
    // cargos en validacion_vacante (acumulado)
    prisma.dimCargos.findMany({
      where:   { estado: 'validacion_vacante' },
      orderBy: { codigoCargo: 'asc' },
      select:  { codigoCargo: true, codigoRegistro: true, efector: true, estado: true, subEstado: true, literalPuestoLegacy: true, especialidadLegacy: true },
    }),
  ])

  // Enriquecer puestos modificados/eliminados con datos de dim_puestos
  const clavesModificados = [...new Set(puestosModificados.map((d) => d.clave))]
  const clavesEliminados  = puestosEliminados.map((d) => d.clave)
  const clavesActividad   = actividadCerrada.map((d) => d.clave)

  const [puestosDetalle, puestosEliminadosDetalle, actividadDetalle] = await Promise.all([
    clavesModificados.length
      ? prisma.dimPuestos.findMany({ where: { idSialRol: { in: clavesModificados } } })
      : [],
    clavesEliminados.length
      ? prisma.dimPuestos.findMany({ where: { idSialRol: { in: clavesEliminados } } })
      : [],
    clavesActividad.length
      ? prisma.dimActividadHechos.findMany({ where: { idSialRol: { in: clavesActividad } }, orderBy: { fechaDesde: 'desc' } })
      : [],
  ])

  return {
    sesionActual: sesion,
    sesiones,
    incidencias,
    puestos: {
      modificados: puestosModificados,
      eliminados:  puestosEliminados,
      detalle:     puestosDetalle,
      eliminadosDetalle: puestosEliminadosDetalle,
    },
    actividad: {
      cerradas: actividadCerrada,
      detalle:  actividadDetalle,
    },
    personas: { nuevas: personasNuevas },
    cargosVV,
  }
}

// ─── Concursos ───────────────────────────────────────────────────────────────

export async function listDimConcursosService(q: DimConcursosQuery) {
  // efectorIds: lista separada por comas de siglas (OR), tiene prioridad sobre efector
  const efectores = q.efectorIds ? q.efectorIds.split(',').map((s) => s.trim()).filter(Boolean) : null

  // Rangos de fecha: baja (en dim_concurso_cph.fecha_baja) y concurso (createdAt)
  const fechaBajaDesde  = q.fechaBajaDesde  ? new Date(q.fechaBajaDesde)  : null
  const fechaBajaHasta  = q.fechaBajaHasta  ? new Date(q.fechaBajaHasta)  : null
  const fechaConcursoDesde = q.fechaConcursoDesde ? new Date(q.fechaConcursoDesde) : null
  const fechaConcursoHasta = q.fechaConcursoHasta ? new Date(q.fechaConcursoHasta) : null

  const where: Prisma.DimConcursoWhereInput = {
    ...(q.tipo           && { tipo:           q.tipo }),
    ...(q.estado         && { estado:         q.estado }),
    ...(efectores        ? { efector: { in: efectores } } : q.efector ? { efector: q.efector } : {}),
    ...(q.codigoRegistro && { codigoRegistro: q.codigoRegistro }),
    ...(q.motivoOrigen   && { motivoOrigen:   q.motivoOrigen }),
    // search: busca en efector, codigoCargo, especialidad, literalPuesto, observaciones
    ...(q.search && {
      OR: [
        { efector:        { contains: q.search, mode: 'insensitive' as const } },
        { codigoCargo:    { contains: q.search, mode: 'insensitive' as const } },
        { especialidad:   { is: { nombre: { contains: q.search, mode: 'insensitive' as const } } } },
        { tipoCargo:      { is: { nombre: { contains: q.search, mode: 'insensitive' as const } } } },
        { observaciones:  { contains: q.search, mode: 'insensitive' as const } },
      ],
    }),
    ...(q.especialidad && { especialidad: { is: { nombre: { contains: q.especialidad, mode: 'insensitive' as const } } } }),
    ...(q.puesto       && { tipoCargo:    { is: { nombre: { contains: q.puesto,       mode: 'insensitive' as const } } } }),
    // fecha de concurso (createdAt)
    ...((fechaConcursoDesde || fechaConcursoHasta) && {
      createdAt: {
        ...(fechaConcursoDesde && { gte: fechaConcursoDesde }),
        ...(fechaConcursoHasta && { lte: fechaConcursoHasta }),
      },
    }),
    // fecha de baja: ahora vive en dim_concurso_cph y dim_concurso_ceetps (hijo)
    // pero ee_baja ya está en el padre; el filtro de fecha sigue en el hijo
    ...((fechaBajaDesde || fechaBajaHasta) && {
      OR: [
        { cph:    { fechaBaja: { ...(fechaBajaDesde && { gte: fechaBajaDesde }), ...(fechaBajaHasta && { lte: fechaBajaHasta }) } } },
        { ceetps: { fechaBaja: { ...(fechaBajaDesde && { gte: fechaBajaDesde }), ...(fechaBajaHasta && { lte: fechaBajaHasta }) } } },
      ],
    }),
  }

  const [rows, total] = await Promise.all([
    prisma.dimConcurso.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip:  (q.page - 1) * q.limit,
      take:  q.limit,
      include: {
        efectorRel: { select: { nombre: true } },
        // B-18: el puesto y la especialidad se guardan por id; se resuelven acá
        tipoCargo:    { select: { nombre: true } },
        especialidad: { select: { nombre: true } },
        cph:        true,
        ceetps:     true,
        incidencia: { select: { id: true, tipo: true } },
        etiquetas:  { include: { etiqueta: true } },
      },
    }),
    prisma.dimConcurso.count({ where }),
  ])

  // Enriquecer con litCodReg de dim_carreras (no hay FK en Prisma)
  const crs = [...new Set(rows.map((r) => r.codigoRegistro))]
  const carreras = crs.length
    ? await prisma.dimCarreras.findMany({
        where:  { codigoRegistro: { in: crs } },
        select: { codigoRegistro: true, litCodReg: true },
      })
    : []
  const carreraMap = new Map(carreras.map((c) => [c.codigoRegistro, c.litCodReg]))

  // Se aplanan `tipoCargo`/`especialidad` a strings (literalPuesto/especialidad) para
  // mantener el contrato que consume el frontend.
  const enriched = rows.map(({ tipoCargo, especialidad, ...r }) => ({
    ...r,
    literalPuesto: tipoCargo?.nombre ?? null,
    especialidad:  especialidad?.nombre ?? null,
    carreraRel: { litCodReg: carreraMap.get(r.codigoRegistro) ?? null },
  }))

  return { rows: enriched, total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit) }
}

export async function getDimConcursoService(id: string) {
  const c = await prisma.dimConcurso.findUnique({
    where: { id },
    include: {
      efectorRel: { select: { nombre: true } },
      tipoCargo:    { select: { nombre: true } },
      especialidad: { select: { nombre: true } },
      cph:        true,
      ceetps:     true,
      incidencia: { select: { id: true, tipo: true, idSialRol: true, cuil: true } },
      sesion:     { select: { fechaArchivo: true } },
      etiquetas:  { include: { etiqueta: true } },
    },
  })
  if (!c) throw AppError.notFound('Concurso no encontrado')
  const { tipoCargo, especialidad, ...resto } = c
  return { ...resto, literalPuesto: tipoCargo?.nombre ?? null, especialidad: especialidad?.nombre ?? null }
}

// B-13: Desaparición y Cambios de campos comparan dos padrones completos. Una carga solo
// de Bajas (15 mil filas) contra el padrón (65 mil) hacía aparecer ~50 mil "desaparecidos".
// Se comparan únicamente cargas que incluyen un Cargos_salud (una sesión con varios
// archivos guarda en `tipo` solo el primero, por eso también se mira el nombre del archivo).
async function ultimasSesionesPadronCompleto() {
  const candidatas = await prisma.dimCargaSesion.findMany({
    where:   { estado: 'completado' },
    orderBy: { finalizadoAt: 'desc' },
    take:    30,
    select:  { id: true, tipo: true, fechaArchivo: true, finalizadoAt: true, archivos: { select: { filename: true } } },
  })
  return candidatas
    .filter((s) => s.tipo === 'cargos_salud' || s.archivos.some((a) => detectarTipo(a.filename) === 'cargos_salud'))
    .slice(0, 2)
    .map(({ id, fechaArchivo, finalizadoAt }) => ({ id, fechaArchivo, finalizadoAt }))
}

// Prisma falla con P2029 si un `in` supera ~32.000 parámetros: se consulta por lotes.
const LOTE_IN = 10_000
function enLotes<T>(arr: T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += LOTE_IN) out.push(arr.slice(i, i + LOTE_IN))
  return out
}

// ─── I-J3: Desaparición del padrón sin baja SIAL ─────────────────────────────
// Puestos que estaban en el snapshot anterior y no aparecen en el actual,
// pero tampoco tienen puestoHasta registrado en dim_puestos (no hay baja formal).

export async function getDesaparicionSinBajaService(q: PaginadoQuery) {
  // Últimas dos sesiones completadas con snapshot
  const ultimasSesiones = await ultimasSesionesPadronCompleto()
  if (ultimasSesiones.length < 2) {
    return { rows: [], total: 0, page: q.page, limit: q.limit, pages: 0, sesiones: ultimasSesiones }
  }

  const [sesionActual, sesionAnterior] = ultimasSesiones as [typeof ultimasSesiones[0], typeof ultimasSesiones[0]]

  // IDs presentes en el snapshot actual
  const snapshotActual = await prisma.dimCargaPadronSnapshot.findMany({
    where:  { sesionId: sesionActual.id },
    select: { idSialRol: true },
  })
  const idsActuales = new Set(snapshotActual.map((s) => s.idSialRol))

  // IDs del snapshot anterior que desaparecieron
  const snapshotAnterior = await prisma.dimCargaPadronSnapshot.findMany({
    where:  { sesionId: sesionAnterior.id },
    select: { idSialRol: true, cuil: true, apellidoNombre: true, codigoRegistro: true, litCodReg: true },
  })
  const desaparecidos = snapshotAnterior.filter((s) => !idsActuales.has(s.idSialRol))
  const idsDesaparecidos = desaparecidos.map((s) => s.idSialRol)

  if (!idsDesaparecidos.length) {
    return { rows: [], total: 0, page: q.page, limit: q.limit, pages: 0, sesiones: { actual: sesionActual, anterior: sesionAnterior } }
  }

  // Filtrar los que SÍ tienen baja registrada (puestoHasta != null) — esos no son incidencia
  const idsConBaja = new Set<string>()
  for (const lote of enLotes(idsDesaparecidos)) {
    const conBaja = await prisma.dimPuestos.findMany({
      where:  { idSialRol: { in: lote }, puestoHasta: { not: null } },
      select: { idSialRol: true },
    })
    for (const p of conBaja) idsConBaja.add(p.idSialRol)
  }

  let sinBaja = desaparecidos.filter((s) => !idsConBaja.has(s.idSialRol))

  // Filtros opcionales
  if (q.efector) {
    const ids = new Set<string>()
    for (const lote of enLotes(sinBaja.map((s) => s.idSialRol))) {
      const puestosEfector = await prisma.dimPuestos.findMany({
        where:  { idSialRol: { in: lote }, hospitalSigla: q.efector },
        select: { idSialRol: true },
      })
      for (const p of puestosEfector) ids.add(p.idSialRol)
    }
    sinBaja = sinBaja.filter((s) => ids.has(s.idSialRol))
  }
  if (q.codigoRegistro) {
    sinBaja = sinBaja.filter((s) => s.codigoRegistro === q.codigoRegistro)
  }

  const total = sinBaja.length
  const paginados = sinBaja.slice((q.page - 1) * q.limit, q.page * q.limit)

  // Enriquecer con datos de dim_puestos
  const idsPaginados = paginados.map((s) => s.idSialRol)
  const puestosDetalle = idsPaginados.length
    ? await prisma.dimPuestos.findMany({ where: { idSialRol: { in: idsPaginados } } })
    : []
  const puestoMap = new Map(puestosDetalle.map((p) => [p.idSialRol, p]))

  const rows = paginados.map((s) => ({ ...s, puesto: puestoMap.get(s.idSialRol) ?? null }))

  return {
    rows,
    total,
    page:    q.page,
    limit:   q.limit,
    pages:   Math.ceil(total / q.limit),
    sesiones: { actual: sesionActual, anterior: sesionAnterior },
  }
}

// ─── I-J4: Cambios en campos del padrón ──────────────────────────────────────
// Puestos presentes en ambos snapshots donde cambiaron campos clave.

const CAMPOS_DIFF = ['situacionRevista', 'codigoRegistro', 'litCodReg', 'codRep'] as const
type CampoDiff = typeof CAMPOS_DIFF[number]

export async function getCamposCambiadosService(q: PaginadoQuery) {
  const ultimasSesiones = await ultimasSesionesPadronCompleto()
  if (ultimasSesiones.length < 2) {
    return { rows: [], total: 0, page: q.page, limit: q.limit, pages: 0, sesiones: ultimasSesiones }
  }

  const [sesionActual, sesionAnterior] = ultimasSesiones as [typeof ultimasSesiones[0], typeof ultimasSesiones[0]]

  const [snapActual, snapAnterior] = await Promise.all([
    prisma.dimCargaPadronSnapshot.findMany({
      where:  { sesionId: sesionActual.id },
      select: { idSialRol: true, situacionRevista: true, codigoRegistro: true, litCodReg: true, codRep: true },
    }),
    prisma.dimCargaPadronSnapshot.findMany({
      where:  { sesionId: sesionAnterior.id },
      select: { idSialRol: true, situacionRevista: true, codigoRegistro: true, litCodReg: true, codRep: true },
    }),
  ])

  const mapaAnterior = new Map(snapAnterior.map((s) => [s.idSialRol, s]))

  type FilaCambio = {
    idSialRol: string
    cambios: { campo: CampoDiff; anterior: string | null; nuevo: string | null }[]
  }

  let cambios: FilaCambio[] = []
  for (const actual of snapActual) {
    const anterior = mapaAnterior.get(actual.idSialRol)
    if (!anterior) continue
    const diffs = CAMPOS_DIFF
      .filter((c) => (actual[c] ?? null) !== (anterior[c] ?? null))
      .map((c) => ({ campo: c, anterior: anterior[c] ?? null, nuevo: actual[c] ?? null }))
    if (diffs.length) cambios.push({ idSialRol: actual.idSialRol, cambios: diffs })
  }

  // Filtros opcionales
  if (q.codigoRegistro) {
    const ids = new Set(
      snapActual
        .filter((s) => s.codigoRegistro === q.codigoRegistro)
        .map((s) => s.idSialRol)
    )
    cambios = cambios.filter((c) => ids.has(c.idSialRol))
  }
  if (q.efector) {
    const ids = new Set<string>()
    for (const lote of enLotes(cambios.map((c) => c.idSialRol))) {
      const puestosEfector = await prisma.dimPuestos.findMany({
        where:  { idSialRol: { in: lote }, hospitalSigla: q.efector },
        select: { idSialRol: true },
      })
      for (const p of puestosEfector) ids.add(p.idSialRol)
    }
    cambios = cambios.filter((c) => ids.has(c.idSialRol))
  }

  const total = cambios.length
  const paginados = cambios.slice((q.page - 1) * q.limit, q.page * q.limit)

  // Enriquecer con datos de dim_puestos
  const idsPaginados = paginados.map((c) => c.idSialRol)
  const puestosDetalle = idsPaginados.length
    ? await prisma.dimPuestos.findMany({ where: { idSialRol: { in: idsPaginados } } })
    : []
  const puestoMap = new Map(puestosDetalle.map((p) => [p.idSialRol, p]))

  const rows = paginados.map((c) => ({ ...c, puesto: puestoMap.get(c.idSialRol) ?? null }))

  return {
    rows,
    total,
    page:    q.page,
    limit:   q.limit,
    pages:   Math.ceil(total / q.limit),
    sesiones: { actual: sesionActual, anterior: sesionAnterior },
  }
}

// ─── I-J5: Bloqueados ────────────────────────────────────────────────────────
// Puestos con bloqDesde != null y puestoHasta = null (activos pero bloqueados).

export async function getBloqueadosService(q: PaginadoQuery) {
  const where = {
    bloqDesde:   { not: null as null },
    puestoHasta: null,
    ...(q.efector        && { hospitalSigla:    q.efector }),
    ...(q.codigoRegistro && { codigoRegistro: q.codigoRegistro }),
  }

  const [rows, total] = await Promise.all([
    prisma.dimPuestos.findMany({
      where,
      orderBy: { bloqDesde: 'desc' },
      skip:    (q.page - 1) * q.limit,
      take:    q.limit,
      include: { efector: { select: { nombre: true } }, carrera: { select: { litCodReg: true } } },
    }),
    prisma.dimPuestos.count({ where }),
  ])

  return { rows, total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit) }
}
