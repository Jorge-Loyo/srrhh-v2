import { esConduccionPorPrefijo, esConduccionPorLiteral } from '../../shared/codigoCargo.js'
import { pasoConcurso } from '@srrhh/types'
import { Prisma, type DimEstadoConcurso, type TipoConcurso } from '@prisma/client'
import { PREFIJOS_CONDUCCION, CR_SIEMPRE_CONDUCCION } from '../../shared/codigoCargo.js'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { registrarRetencionTx } from '../retenciones/retenciones.service.js'
import { DIM_CARGO_ESTADO } from '../../shared/dimCargoEstados.js'
import { normalizarSituacionRevista } from '../../shared/situacionRevista.js'
import { detectarTipo } from '../carga-semanal/carga-semanal.schema.js'
import { crearConcursoDimTx } from './dim-concurso.helpers.js'
import { registrarGestionConcursoTx, resolverDocRespaldAltaTx } from '../dim-gestiones-concurso/gestiones.registro.js'
import { esCargoNoConcursable } from '../../shared/jefaturaBase.js'
import { clasificarGestionablesBulk } from '../carga-semanal/procesadores/gestionables.js'
import { ESTADOS_CONCURSO_ABIERTO } from '../../shared/concursoAbierto.js'
import type { BajasSinConcursoQuery, BloqueadosQuery, RetencionesQuery } from './dim-incidencias.schema.js'
import { prefijoPropuesta } from '../actualizadores/concursos/cargoBaja.js'
import { crearCatalogos } from '../actualizadores/catalogos.js'
import { siguienteCodigoCargoDim } from '../../shared/codigoCargoDim.js'
import { modalidadPorCodigo } from '../../shared/modalidadCph.js'
import type { DimIncidenciasQuery, DimConcursosQuery, PaginadoQuery, AltaPorBajaBody, BorradorAltaPorBajaBody, DimCargosQuery } from './dim-incidencias.schema.js'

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
  // Jefaturas ENF-J/TEC-J/SGAII-J/EG-J y EG se designan: no se concursan.
  cargos = cargos.filter((c) => !esCargoNoConcursable(c.cargoCodigo))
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
  if (esCargoNoConcursable(datos.cargoCodigo)) return null
  const carrera = await resolverCarreraGestionable(tx, datos.codigoRegistroId)
  if (!carrera) return null
  // El tipo (CPH/CEETPS) lo resuelve crearConcursoDimTx: único camino de creación (B-17).
  const { codigoRegistro } = carrera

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

  return crearConcursoDimTx(tx, {
    codigoCargo,
    respaldo:     { efector: datos.hospitalSigla, codigoRegistro },
    ids,
    motivoOrigen: datos.motivoOrigen ?? 'baja',
    observaciones: datos.observaciones,
    eeBaja:       datos.eeBaja,
    fechaBaja:    datos.fechaBaja,
  })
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

  const concurso = await prisma.$transaction(async (tx) => {
    // ── Crear DimConcurso + hijo dim_* (tipo desde dim_gestionables) ────────
    // dim_concurso guarda puesto y especialidad por id (el esquema ya no tiene los textos)
    const ids = await resolverTipoCargoEspecialidad(tx, inc.codigoRegistro, inc.literalPuesto, inc.especialidad)
    const c = await crearConcursoDimTx(tx, {
      codigoCargo:   inc.codigoCargo,
      respaldo:      { efector: inc.efector, codigoRegistro: inc.codigoRegistro },
      ids,
      motivoOrigen:  inc.tipo,
      observaciones,
    })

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
            estado:         DIM_CARGO_ESTADO.EN_VALIDACION,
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
      where:   { estado: DIM_CARGO_ESTADO.EN_VALIDACION },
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

// Pasos CPH en orden: cada dato se exige desde su paso en adelante (regla del listado anterior, más C2).
const PASOS_CPH = [
  'a-autzn', 'b-sorteo jur', 'c-dispo de llamado', 'c2-inscripcion ex', 'd-examen publicado', 'e-orden de merito',
  'f-ifacs', 'g-insal', 'h-tad', 'i-carga docu', 'j-apto med', 'k-ite', 'l-pycto de reso', 'm-reso a la firma',
  'n-designado', 'o-alta sial',
]
function condicionFaltantes(): Prisma.DimConcursoWhereInput {
  const desde = (paso: string) => ({ subEstado: { in: PASOS_CPH.slice(PASOS_CPH.indexOf(paso)) } })
  return {
    estado: { in: ['no_iniciado', 'autorizado', 'activo'] },
    cph: { is: { suspendido: false, OR: [
      { ...desde('a-autzn'), fechaAutorizacion: null },
      { ...desde('c-dispo de llamado'), disposicion: null },
      { ...desde('d-examen publicado'), OR: [{ fechaInscDesde: null }, { fechaInscHasta: null }] },
      { ...desde('e-orden de merito'), fechaOrdenMerito: null },
      { ...desde('f-ifacs'), fechaIfacs: null },
      { ...desde('g-insal'), fechaInsal: null },
      { ...desde('h-tad'), eeDesignacion: null },
      { ...desde('n-designado'), resolucionDesignacion: null },
    ] } },
  }
}

// ─── Concursos ───────────────────────────────────────────────────────────────

// Motivos de dim_concurso por tipo de origen: vocabulario del Actualizador y del sistema.
const MOTIVOS_POR_TIPO_ORIGEN: Record<'alta_por_baja' | 'ampliacion' | 'retencion' | 'cobertura', string[]> = {
  alta_por_baja: ['baja', 'alta_por_baja', 'baja_gestionable'],
  ampliacion:    ['ampliacion', 'nuevo_cargo', 'puesto_nuevo_gestionable'],
  retencion:     ['retencion', 'retencion_de_cargo'],
  cobertura:     ['cobertura_dotacion'],
}

// Clave AAAA-número de un expediente: "EX-2026-27159655- -GCABA-HGAP" y "2026-27159655" dan la misma clave.
const RE_CLAVE_EXPEDIENTE = /(\d{4})-0*(\d+)/
export function claveExpediente(texto: string): string | null {
  const m = RE_CLAVE_EXPEDIENTE.exec(texto)
  return m ? `${m[1]}-${m[2]}` : null
}
/** Condiciones OR del buscador de concursos: expedientes, persona de la baja y persona designada. */
async function condicionesBusqueda(search: string): Promise<Prisma.DimConcursoWhereInput[]> {
  const ci = (v: string) => ({ contains: v, mode: 'insensitive' as const })
  const condiciones: Prisma.DimConcursoWhereInput[] = [
    { efector:        ci(search) },
    { codigoCargo:    ci(search) },
    { especialidad:   { is: { nombre: ci(search) } } },
    { tipoCargo:      { is: { nombre: ci(search) } } },
    { observaciones:  ci(search) },
    // expedientes tal cual se escribieron (parcial, número suelto, otros formatos)
    { eeConcurso: ci(search) },
    { eeBaja:     ci(search) },
    // persona designada (CPH: referencia + persona; CEETPS: persona)
    { cph:    { is: { OR: [
      { designadoRefNombre: ci(search) },
      { designadoRefCuil:   { contains: search } },
      { personaDesignada:   { is: { OR: [{ apellidoNombre: ci(search) }, { cuil: { contains: search } }] } } },
    ] } } },
    { ceetps: { is: { personaDesignada: { is: { OR: [{ apellidoNombre: ci(search) }, { cuil: { contains: search } }] } } } } },
  ]
  // Expediente en cualquier formato (completo o corto): se compara la parte AAAA-número de columna y texto.
  const clave = claveExpediente(search)
  if (clave) {
    const ids = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id::text AS id FROM dim_concurso
      WHERE array_to_string(regexp_match(ee_concurso, '(\\d{4})-0*(\\d+)'), '-') = ${clave}
         OR array_to_string(regexp_match(ee_baja,     '(\\d{4})-0*(\\d+)'), '-') = ${clave}`)
    if (ids.length) condiciones.push({ id: { in: ids.map((r) => r.id) } })
  }
  // Persona que ocupaba el cargo: id_sial_rol_baja → dim_actividad_hechos.cuil → dim_personas
  if (search.length >= 3) {
    const personas = await prisma.dimPersonas.findMany({
      where:  { OR: [{ apellidoNombre: ci(search) }, { cuil: { contains: search } }] },
      select: { cuil: true },
      take:   5000,
    })
    if (personas.length) {
      const actividad = await prisma.dimActividadHechos.findMany({
        where:    { cuil: { in: personas.map((p) => p.cuil) } },
        select:   { idSialRol: true },
        distinct: ['idSialRol'],
        take:     50000,
      })
      if (actividad.length) condiciones.push({ idSialRolBaja: { in: actividad.map((a) => a.idSialRol) } })
    }
  }
  return condiciones
}
function ordenConcursos(q: DimConcursosQuery): Prisma.DimConcursoOrderByWithRelationInput[] {
  const dir = q.orden
  if (q.ordenarPor === 'fecha_baja') {
    const nulosAlFinal = { sort: dir, nulls: 'last' as const }
    return [{ cph: { fechaBaja: nulosAlFinal } }, { ceetps: { fechaBaja: nulosAlFinal } }, { createdAt: dir }, { id: 'asc' }]
  }
  return [{ createdAt: dir }, { id: 'asc' }]
}
/**
 * Ids ordenados por la clave del expediente (año y número como enteros); sin expediente al final en ambos
 * sentidos y, a igual clave, por id. Se ordenan solo los que cumplen el filtro: antes se ordenaba toda
 * dim_concurso en SQL con regexp_match (~700 ms por pedido).
 */
export function idsOrdenadosPorExpediente(filas: { id: string; eeConcurso: string | null }[], dir: 'asc' | 'desc'): string[] {
  const clave = (ee: string | null) => {
    const m = ee ? RE_CLAVE_EXPEDIENTE.exec(ee) : null
    return m ? { anio: Number(m[1]), numero: BigInt(m[2]) } : null
  }
  const signo = dir === 'asc' ? 1 : -1
  return filas
    .map((f) => ({ id: f.id, k: clave(f.eeConcurso) }))
    .sort((a, b) => {
      if (!a.k || !b.k) return a.k === b.k ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.k ? -1 : 1
      if (a.k.anio !== b.k.anio) return signo * (a.k.anio - b.k.anio)
      if (a.k.numero !== b.k.numero) return signo * (a.k.numero < b.k.numero ? -1 : 1)
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    })
    .map((f) => f.id)
}
/**
 * Relaciones de la página del listado, pedidas en paralelo. Con include, Prisma hacía una consulta por relación
 * una detrás de otra (8 viajes a Neon). Devuelve la misma forma que el include de antes, con `tipoCargo` y
 * `especialidad` aplanados a strings (contrato del frontend, B-18) y `carreraRel` de dim_carreras (sin FK).
 */
async function conRelacionesDeLista<T extends { id: string; efector: string; tipoCargoid: number | null; especialidadId: number | null; codigoRegistro: string }>(rows: T[]) {
  if (!rows.length) return []
  const ids = rows.map((r) => r.id)
  const unicos = <V>(xs: (V | null)[]) => [...new Set(xs.filter((x): x is V => x != null))]
  const [efectores, puestos, especialidades, cphs, ceetpss, incidencias, etiquetas, carreras] = await Promise.all([
    prisma.dimEfectores.findMany({ where: { sigla: { in: unicos(rows.map((r) => r.efector)) } }, select: { sigla: true, nombre: true } }),
    prisma.dimTiposCargos.findMany({ where: { id: { in: unicos(rows.map((r) => r.tipoCargoid)) } }, select: { id: true, nombre: true } }),
    prisma.dimEspecialidades.findMany({ where: { id: { in: unicos(rows.map((r) => r.especialidadId)) } }, select: { id: true, nombre: true } }),
    prisma.dimConcursoCph.findMany({ where: { concursoId: { in: ids } } }),
    prisma.dimConcursoCeetps.findMany({ where: { concursoId: { in: ids } } }),
    prisma.dimIncidencia.findMany({ where: { concursoId: { in: ids } }, select: { id: true, tipo: true, concursoId: true } }),
    prisma.dimEtiquetaConcurso.findMany({ where: { concursoId: { in: ids } }, include: { etiqueta: true } }),
    prisma.dimCarreras.findMany({ where: { codigoRegistro: { in: unicos(rows.map((r) => r.codigoRegistro)) } }, select: { codigoRegistro: true, litCodReg: true } }),
  ])
  const nombreEfector = new Map(efectores.map((e) => [e.sigla, e.nombre]))
  const puesto = new Map(puestos.map((p) => [p.id, p.nombre]))
  const especialidad = new Map(especialidades.map((e) => [e.id, e.nombre]))
  const cph = new Map(cphs.map((h) => [h.concursoId, h]))
  const ceetps = new Map(ceetpss.map((h) => [h.concursoId, h]))
  const incidencia = new Map(incidencias.map(({ concursoId, ...i }) => [concursoId, i]))
  const carrera = new Map(carreras.map((c) => [c.codigoRegistro, c.litCodReg]))
  return rows.map((r) => ({
    ...r,
    efectorRel: { nombre: nombreEfector.get(r.efector) ?? null },
    cph: cph.get(r.id) ?? null,
    ceetps: ceetps.get(r.id) ?? null,
    incidencia: incidencia.get(r.id) ?? null,
    etiquetas: etiquetas.filter((e) => e.concursoId === r.id),
    literalPuesto: r.tipoCargoid != null ? puesto.get(r.tipoCargoid) ?? null : null,
    especialidad: r.especialidadId != null ? especialidad.get(r.especialidadId) ?? null : null,
    carreraRel: { litCodReg: carrera.get(r.codigoRegistro) ?? null },
  }))
}
export async function listDimConcursosService(q: DimConcursosQuery, usuarioId?: string) {
  // efectorIds: lista separada por comas de siglas (OR), tiene prioridad sobre efector
  let efectores = q.efectorIds ? q.efectorIds.split(',').map((s) => s.trim()).filter(Boolean) : null
  // "Mis efectores": se cruza con los efectores asignados al usuario (sin asignados, no trae nada).
  if (q.misEfectores) {
    const mios = usuarioId
      ? (await prisma.dimUsuarioEfector.findMany({ where: { usuarioId }, select: { efector: true } })).map((e) => e.efector)
      : []
    efectores = efectores ? efectores.filter((e) => mios.includes(e)) : mios
    if (!efectores.length) efectores = ['__sin_efectores__']
  }

  // Rangos de fecha: baja (en dim_concurso_cph.fecha_baja) y concurso (createdAt)
  const fechaBajaDesde  = q.fechaBajaDesde  ? new Date(q.fechaBajaDesde)  : null
  const fechaBajaHasta  = q.fechaBajaHasta  ? new Date(q.fechaBajaHasta)  : null
  // created_at tiene hora: se toman días completos de Argentina (UTC-3 todo el año).
  const inicioDelDia = (dia: string) => new Date(`${dia}T00:00:00-03:00`)
  const fechaConcursoDesde = q.fechaConcursoDesde ? inicioDelDia(q.fechaConcursoDesde) : null
  const fechaConcursoHasta = q.fechaConcursoHasta ? new Date(inicioDelDia(q.fechaConcursoHasta).getTime() + 86_400_000) : null

  const and: Prisma.DimConcursoWhereInput[] = []
  if (q.search) and.push({ OR: await condicionesBusqueda(q.search) })
  // fecha de baja: vive en dim_concurso_cph y dim_concurso_ceetps (hijos)
  if (fechaBajaDesde || fechaBajaHasta) {
    const rango = { ...(fechaBajaDesde && { gte: fechaBajaDesde }), ...(fechaBajaHasta && { lte: fechaBajaHasta }) }
    and.push({ OR: [{ cph: { fechaBaja: rango } }, { ceetps: { fechaBaja: rango } }] })
  }
  if (q.subEstado) and.push({ OR: [{ cph: { subEstado: q.subEstado } }, { ceetps: { subEstado: q.subEstado } }] })
  // "Con persona" incluye la cargada por referencia (todavía no está en el padrón).
  if (q.personaOm !== undefined) {
    const campos = ['inscriptoReservadoId', 'personaDesignadaId', 'designadoRefCuil', 'designadoRefNombre']
    and.push({ cph: { is: q.personaOm
      ? { OR: campos.map((c) => ({ [c]: { not: null } })) }
      : Object.fromEntries(campos.map((c) => [c, null])) } })
  }
  if (q.validado !== undefined) and.push({ cph: { is: { validado: q.validado } } })
  if (q.conFaltantes) and.push(condicionFaltantes())
  const where: Prisma.DimConcursoWhereInput = {
    ...(q.tipo           && { tipo:           q.tipo }),
    ...(q.estado         && { estado:         q.estado as DimEstadoConcurso }),
    ...(q.etapaDesde     && { etapa: { gte: q.etapaDesde } }),
    ...(q.etapaDesde && !q.estado && { estado: { in: ['activo', 'autorizado'] as DimEstadoConcurso[] } }),
    ...(efectores        ? { efector: { in: efectores } } : q.efector ? { efector: q.efector } : {}),
    ...(q.codigoRegistro && { codigoRegistro: q.codigoRegistro }),
    ...(q.motivoOrigen   && { motivoOrigen:   q.motivoOrigen }),
    ...(q.tipoOrigen     && { motivoOrigen:   { in: MOTIVOS_POR_TIPO_ORIGEN[q.tipoOrigen] } }),
    ...(q.especialidad && { especialidad: { is: { nombre: { contains: q.especialidad, mode: 'insensitive' as const } } } }),
    ...(q.puesto       && { tipoCargo:    { is: { nombre: { contains: q.puesto,       mode: 'insensitive' as const } } } }),
    // fecha de concurso (createdAt)
    ...((fechaConcursoDesde || fechaConcursoHasta) && {
      createdAt: {
        ...(fechaConcursoDesde && { gte: fechaConcursoDesde }),
        ...(fechaConcursoHasta && { lt: fechaConcursoHasta }),
      },
    }),
    ...(q.tipoCargoId    && { tipoCargoid:    q.tipoCargoId }),
    ...(q.especialidadId && { especialidadId: q.especialidadId }),
    ...(q.etiquetaIds?.length && { etiquetas: { some: { etiquetaId: { in: q.etiquetaIds } } } }),
    // search y fecha de baja son cada uno un OR: se combinan con AND para que no se pisen
    ...(and.length && { AND: and }),
  }
  // Etapa y Tipo de cargo no son columnas: se calculan acá y se filtra por los ids que coinciden.
  if (q.etapa || q.conduccion !== undefined) {
    const candidatos = await prisma.dimConcurso.findMany({
      where,
      select: {
        id: true, tipo: true, etapa: true, codigoCargo: true, tipoCargo: { select: { nombre: true } },
        cph: { select: { subEstado: true, puestoSolicitado: true } },
        ceetps: { select: { subEstado: true, puestoSolicitado: true } },
      },
    })
    const ids = candidatos
      .filter((c) => {
        const hijo = c.cph ?? c.ceetps
        if (q.etapa && pasoConcurso({ tipo: c.tipo, etapa: c.etapa, subEstado: hijo?.subEstado ?? null }).paso !== q.etapa) return false
        if (q.conduccion === undefined) return true
        const esConduccion = esConduccionPorPrefijo(c.codigoCargo) || esConduccionPorLiteral(hijo?.puestoSolicitado ?? c.tipoCargo?.nombre)
        return esConduccion === q.conduccion
      })
      .map((c) => c.id)
    where.AND = [...and, { id: { in: ids } }]
  }
  let rows, total: number
  if (q.ordenarPor === 'fecha_ee_concurso') {
    // Orden por la clave AAAA-número de ee_concurso: se filtra con el where, se ordenan acá los ids y se pagina.
    const ids = idsOrdenadosPorExpediente(await prisma.dimConcurso.findMany({ where, select: { id: true, eeConcurso: true } }), q.orden)
    total = ids.length
    const pagina = ids.slice((q.page - 1) * q.limit, q.page * q.limit)
    const items = pagina.length ? await prisma.dimConcurso.findMany({ where: { id: { in: pagina } } }) : []
    const porId = new Map(items.map((r) => [r.id, r]))
    rows = pagina.map((id) => porId.get(id)).filter((r): r is NonNullable<typeof r> => !!r)
  } else {
    ;[rows, total] = await Promise.all([
      prisma.dimConcurso.findMany({
        where,
        orderBy: ordenConcursos(q),
        skip:  (q.page - 1) * q.limit,
        take:  q.limit,
      }),
      prisma.dimConcurso.count({ where }),
    ])
  }
  const enriched = await conRelacionesDeLista(rows)

  return { rows: enriched, total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit) }
}

/** Catálogos para los filtros de la bandeja de concursos: solo lo que usan los concursos de dim_concurso. */
export async function listDimConcursosCatalogosService() {
  const usados = await prisma.dimConcurso.findMany({ distinct: ['codigoRegistro'], select: { codigoRegistro: true } })
  const [carreras, puestos, especialidades, efectores] = await Promise.all([
    prisma.dimCarreras.findMany({
      where:   { codigoRegistro: { in: usados.map((u) => u.codigoRegistro) } },
      select:  { codigoRegistro: true, litCodReg: true },
      orderBy: { litCodReg: 'asc' },
    }),
    prisma.dimTiposCargos.findMany({
      where:   { concursos: { some: {} } },
      select:  { id: true, nombre: true, codigoRegistro: true },
      orderBy: { nombre: 'asc' },
    }),
    prisma.dimEspecialidades.findMany({
      where:   { concursos: { some: {} } },
      select:  { id: true, nombre: true, tipoCargoid: true },
      orderBy: { nombre: 'asc' },
    }),
    prisma.dimEfectores.findMany({
      where:   { concursos: { some: {} } },
      select:  { sigla: true, nombre: true },
      orderBy: { sigla: 'asc' },
    }),
  ])
  return { carreras, puestos, especialidades, efectores }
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

const DEL_PADRON = Prisma.sql`(origen = 'cargos_salud' OR origen IS NULL)`

// Prisma falla con P2029 si un `in` supera ~32.000 parámetros: se consulta por lotes.
const LOTE_IN = 10_000
function enLotes<T>(arr: T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += LOTE_IN) out.push(arr.slice(i, i + LOTE_IN))
  return out
}

// ─── I-J3: Desaparición del padrón sin baja SIAL ─────────────────────────────
// Roles que estaban VIGENTES en el padrón anterior (Cargos Salud) y no vienen en el actual, sin que haya baja:
// no están en el archivo de Bajas Salud de la carga actual, no tienen baja semanal (dim_puestos.bajas_exist) ni
// figuran en Bajas SIAL. Un rol cuyo mandato vencía antes del corte actual no es incidencia (dejó de estar vigente).
// Solo se comparan filas de Cargos Salud (el snapshot guarda también las de Bajas Salud en la misma sesión).

export async function getDesaparicionSinBajaService(q: PaginadoQuery) {
  const ultimasSesiones = await ultimasSesionesPadronCompleto()
  if (ultimasSesiones.length < 2) {
    return { rows: [], total: 0, page: q.page, limit: q.limit, pages: 0, sesiones: ultimasSesiones }
  }
  const [sesionActual, sesionAnterior] = ultimasSesiones as [typeof ultimasSesiones[0], typeof ultimasSesiones[0]]
  const filas = await prisma.$queryRaw<{ idSialRol: string; cuil: string | null; apellidoNombre: string | null; codigoRegistro: string | null; litCodReg: string | null; cargoHasta: Date | null }[]>(Prisma.sql`
    WITH actual AS (SELECT DISTINCT id_sial_rol FROM dim_carga_padron_snapshot WHERE sesion_id = ${sesionActual.id}::uuid AND ${DEL_PADRON}),
         corte AS (SELECT max(fecha_corte) AS f FROM dim_carga_padron_snapshot WHERE sesion_id = ${sesionActual.id}::uuid)
    SELECT DISTINCT ON (an.id_sial_rol) an.id_sial_rol AS "idSialRol", an.cuil, an.apellido_nombre AS "apellidoNombre",
           an.codigo_registro AS "codigoRegistro", an.lit_cod_reg AS "litCodReg", an.cargo_hasta AS "cargoHasta"
    FROM dim_carga_padron_snapshot an
    WHERE an.sesion_id = ${sesionAnterior.id}::uuid AND ${DEL_PADRON}
      AND (an.cargo_hasta IS NULL OR an.cargo_hasta >= (SELECT f FROM corte))
      AND NOT EXISTS (SELECT 1 FROM actual a WHERE a.id_sial_rol = an.id_sial_rol)
      AND NOT EXISTS (SELECT 1 FROM dim_carga_padron_snapshot b WHERE b.sesion_id = ${sesionActual.id}::uuid AND b.origen = 'bajas_salud' AND b.id_sial_rol = an.id_sial_rol)
      AND NOT EXISTS (SELECT 1 FROM dim_puestos p WHERE p.id_sial_rol = an.id_sial_rol AND p.bajas_exist IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM baja_sial_registros bs WHERE bs.cargo = an.id_sial_rol)
      ${q.codigoRegistro ? Prisma.sql`AND an.codigo_registro = ${q.codigoRegistro}` : Prisma.empty}
      ${q.efector ? Prisma.sql`AND EXISTS (SELECT 1 FROM dim_puestos p WHERE p.id_sial_rol = an.id_sial_rol AND p.efector = ${q.efector})` : Prisma.empty}
    ORDER BY an.id_sial_rol`)
  const total = filas.length
  const paginados = filas.slice((q.page - 1) * q.limit, q.page * q.limit)
  const ids = paginados.map((f) => f.idSialRol)
  const puestos = ids.length ? await prisma.dimPuestos.findMany({ where: { idSialRol: { in: ids } } }) : []
  const puestoMap = new Map(puestos.map((p) => [p.idSialRol, p]))
  const rows = paginados.map((f) => ({ ...f, puesto: puestoMap.get(f.idSialRol) ?? null }))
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
// Puestos presentes en ambos snapshots donde cambiaron campos clave. Un rol puede tener más de una fila
// por carga (p. ej. dos especialidades): se compara el conjunto de valores de cada carga, no fila a fila.
// La comparación se hace en la base para no traer los dos padrones completos.

const CAMPOS_DIFF = ['situacionRevista', 'codigoRegistro', 'litCodReg', 'codRep', 'literalPuesto', 'especialidad'] as const
type CampoDiff = typeof CAMPOS_DIFF[number]
type ValoresCampos = Record<CampoDiff, string | null>

const COLUMNAS_DIFF = ['situacion_revista', 'codigo_registro', 'lit_cod_reg', 'cod_rep', 'literal_puesto', 'especialidad']
const AGREGADOS_DIFF = Prisma.raw(COLUMNAS_DIFF.map((c) => `string_agg(DISTINCT ${c}, ' / ' ORDER BY ${c}) AS ${c}`).join(', '))
const jsonCampos = (alias: string) =>
  Prisma.raw(`jsonb_build_object(${CAMPOS_DIFF.map((c, i) => `'${c}', ${alias}.${COLUMNAS_DIFF[i]}`).join(', ')})`)
const tuplaCampos = (alias: string) => Prisma.raw(`(${COLUMNAS_DIFF.map((c) => `${alias}.${c}`).join(', ')})`)

export async function getCamposCambiadosService(q: PaginadoQuery) {
  const ultimasSesiones = await ultimasSesionesPadronCompleto()
  if (ultimasSesiones.length < 2) {
    return { rows: [], total: 0, page: q.page, limit: q.limit, pages: 0, sesiones: ultimasSesiones }
  }

  const [sesionActual, sesionAnterior] = ultimasSesiones as [typeof ultimasSesiones[0], typeof ultimasSesiones[0]]

  // Filtros opcionales, sobre la carga actual
  const porCarrera = q.codigoRegistro ? Prisma.sql`AND act.carreras_ok` : Prisma.empty
  const porEfector = q.efector
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM dim_puestos pu WHERE pu.id_sial_rol = act.id_sial_rol AND pu.hospital_sigla = ${q.efector})`
    : Prisma.empty

  const filas = await prisma.$queryRaw<{ idSialRol: string; anterior: ValoresCampos; nuevo: ValoresCampos }[]>(Prisma.sql`
    WITH act AS (
      SELECT id_sial_rol, ${AGREGADOS_DIFF}${q.codigoRegistro ? Prisma.sql`, bool_or(codigo_registro = ${q.codigoRegistro}) AS carreras_ok` : Prisma.empty}
      FROM dim_carga_padron_snapshot WHERE sesion_id = ${sesionActual.id}::uuid AND ${DEL_PADRON}
      GROUP BY id_sial_rol
    ), ant AS (
      SELECT id_sial_rol, ${AGREGADOS_DIFF}
      FROM dim_carga_padron_snapshot WHERE sesion_id = ${sesionAnterior.id}::uuid AND ${DEL_PADRON}
      GROUP BY id_sial_rol
    )
    SELECT act.id_sial_rol AS "idSialRol", ${jsonCampos('ant')} AS anterior, ${jsonCampos('act')} AS nuevo
    FROM act JOIN ant USING (id_sial_rol)
    WHERE ${tuplaCampos('act')} IS DISTINCT FROM ${tuplaCampos('ant')} ${porCarrera} ${porEfector}
    ORDER BY act.id_sial_rol`)

  const cambios = filas.map(({ idSialRol, anterior, nuevo }) => ({
    idSialRol,
    cambios: CAMPOS_DIFF
      .filter((c) => (nuevo[c] ?? null) !== (anterior[c] ?? null))
      .map((c) => ({ campo: c, anterior: anterior[c] ?? null, nuevo: nuevo[c] ?? null })),
  }))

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

// Puestos vigentes del último padrón con bloqueo (bloq_desde) en SIAL. Vigente = sin fecha de fin o con fin desde el
// corte en adelante (las jefaturas con mandato también cuentan). Se informa la persona, su cargo y el motivo.
export interface FilaBloqueado {
  idSialRol: string
  literalPuesto: string | null
  especialidad: string | null
  codigoRegistro: string | null
  litCodReg: string | null
  hospitalSigla: string | null
  efectorNombre: string | null
  situacionRevista: string | null
  jcat: string | null
  codRep: string | null
  descRep: string | null
  puestoDesde: Date | null
  puestoHasta: Date | null
  docRespaldAlta: string | null
  bloqDesde: Date | null
  blMotivo: string | null
  dias: number | null
  cuil: string | null
  apellidoNombre: string | null
  codigoCargo: string | null
}

export async function getBloqueadosService(q: BloqueadosQuery) {
  const texto = q.buscar ? `%${q.buscar}%` : null
  const base = Prisma.sql`
    FROM dim_puestos pu
    LEFT JOIN LATERAL (SELECT a.cuil, a.codigo_cargo FROM dim_actividad_hechos a
      WHERE a.id_sial_rol = pu.id_sial_rol AND a.fecha_hasta IS NULL ORDER BY a.fecha_desde DESC LIMIT 1) act ON true
    LEFT JOIN dim_personas per ON per.cuil = act.cuil
    LEFT JOIN dim_carreras ca ON ca.codigo_registro = pu.codigo_registro
    LEFT JOIN dim_efectores ef ON ef.sigla = pu.efector
    WHERE pu.bloq_desde IS NOT NULL
      AND pu.padron_exist = (SELECT max(padron_exist) FROM dim_puestos)
      AND (pu.puesto_hasta IS NULL OR pu.puesto_hasta >= pu.padron_exist)
      ${q.efector ? Prisma.sql`AND pu.efector = ${q.efector}` : Prisma.empty}
      ${q.codigoRegistro ? Prisma.sql`AND pu.codigo_registro = ${q.codigoRegistro}` : Prisma.empty}
      ${texto ? Prisma.sql`AND (pu.id_sial_rol ILIKE ${texto} OR per.apellido_nombre ILIKE ${texto} OR act.cuil ILIKE ${texto} OR act.codigo_cargo ILIKE ${texto})` : Prisma.empty}`
  const porMotivo = q.motivo
    ? (q.motivo === '(sin motivo)' ? Prisma.sql`AND NULLIF(btrim(pu.bl_motivo), '') IS NULL` : Prisma.sql`AND pu.bl_motivo = ${q.motivo}`)
    : Prisma.empty
  const [rows, motivos] = await Promise.all([
    prisma.$queryRaw<(FilaBloqueado & { total: number })[]>(Prisma.sql`
      SELECT pu.id_sial_rol AS "idSialRol", pu.literal_puesto AS "literalPuesto", pu.especialidad,
        pu.codigo_registro AS "codigoRegistro", ca.lit_cod_reg AS "litCodReg", pu.efector AS "hospitalSigla", ef.nombre AS "efectorNombre",
        pu.situacion_revista AS "situacionRevista", pu.jcat, pu.cod_rep AS "codRep", pu.desc_rep AS "descRep",
        pu.puesto_desde AS "puestoDesde", pu.puesto_hasta AS "puestoHasta", pu.doc_respald_alta AS "docRespaldAlta",
        pu.bloq_desde AS "bloqDesde", NULLIF(btrim(pu.bl_motivo), '') AS "blMotivo", (pu.padron_exist - pu.bloq_desde)::int AS dias,
        act.cuil, per.apellido_nombre AS "apellidoNombre", act.codigo_cargo AS "codigoCargo",
        count(*) OVER ()::int AS total
      ${base} ${porMotivo}
      ORDER BY pu.bloq_desde DESC, pu.id_sial_rol
      LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`),
    prisma.$queryRaw<{ motivo: string; n: number }[]>(Prisma.sql`
      SELECT COALESCE(NULLIF(btrim(pu.bl_motivo), ''), '(sin motivo)') AS motivo, count(*)::int AS n ${base}
      GROUP BY 1 ORDER BY 2 DESC`),
  ])
  const total = rows[0]?.total ?? 0
  return {
    rows: rows.map(({ total: _t, ...r }) => r),
    total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit),
    motivos,
  }
}

// ─── Retenciones: mapa titular → destino y suplentes ─────────────────────────
// Cada actividad abierta en "Retención de cargo" es un titular que conserva su cargo. Se muestra a dónde se fue
// (sus otras actividades abiertas, por CUIL) y quién lo suple (ocupantes del cargo de reemplazo R-/TTR).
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
  desde: Date | null
  puestoHasta: Date | null
  docRetencion: string | null
  reemplazo: string | null
  reemplazoTipo: string | null
  reemplazoEstado: string | null
  suplentes: PersonaRetencion[]
  destinos: PersonaRetencion[]
}

export async function getRetencionesService(q: RetencionesQuery) {
  const texto = q.buscar ? `%${q.buscar}%` : null
  const base = Prisma.sql`
    WITH ret AS (
      SELECT a.id_sial_rol, a.cuil, a.codigo_cargo, a.fecha_desde, pu.literal_puesto, pu.especialidad, pu.codigo_registro,
             COALESCE(g.efector, pu.efector) AS efector, pu.puesto_hasta, NULLIF(btrim(pu.sr_doc_respald), '') AS doc
      FROM dim_actividad_hechos a
      LEFT JOIN dim_puestos pu ON pu.id_sial_rol = a.id_sial_rol
      LEFT JOIN dim_cargos g ON g.codigo_cargo = a.codigo_cargo
      WHERE a.fecha_hasta IS NULL AND lower(unaccent(btrim(coalesce(a.situacion_revista, '')))) = 'retencion de cargo'
        ${q.efector ? Prisma.sql`AND COALESCE(g.efector, pu.efector) = ${q.efector}` : Prisma.empty}
        ${q.codigoRegistro ? Prisma.sql`AND pu.codigo_registro = ${q.codigoRegistro}` : Prisma.empty}
    ), x AS (
      SELECT ret.*, per.apellido_nombre, ef.nombre AS efector_nombre,
        rem.codigo_cargo AS reemplazo, rem.tipo_origen AS reemplazo_tipo, rem.sub_estado AS reemplazo_estado,
        COALESCE((SELECT json_agg(json_build_object(
            'idSialRol', s.id_sial_rol, 'cuil', s.cuil, 'apellidoNombre', ps.apellido_nombre, 'codigoCargo', s.codigo_cargo,
            'literalPuesto', sp.literal_puesto, 'especialidad', sp.especialidad, 'efector', sp.efector,
            'situacionRevista', s.situacion_revista, 'desde', s.fecha_desde) ORDER BY s.fecha_desde)
          FROM dim_actividad_hechos s LEFT JOIN dim_personas ps ON ps.cuil = s.cuil LEFT JOIN dim_puestos sp ON sp.id_sial_rol = s.id_sial_rol
          WHERE s.codigo_cargo = rem.codigo_cargo AND s.fecha_hasta IS NULL), '[]'::json) AS suplentes,
        COALESCE((SELECT json_agg(json_build_object(
            'idSialRol', d.id_sial_rol, 'cuil', d.cuil, 'apellidoNombre', null, 'codigoCargo', d.codigo_cargo,
            'literalPuesto', dp.literal_puesto, 'especialidad', dp.especialidad, 'efector', COALESCE(dg.efector, dp.efector),
            'situacionRevista', d.situacion_revista, 'desde', d.fecha_desde) ORDER BY d.fecha_desde DESC)
          FROM dim_actividad_hechos d LEFT JOIN dim_puestos dp ON dp.id_sial_rol = d.id_sial_rol LEFT JOIN dim_cargos dg ON dg.codigo_cargo = d.codigo_cargo
          WHERE ret.cuil IS NOT NULL AND d.cuil = ret.cuil AND d.id_sial_rol <> ret.id_sial_rol AND d.fecha_hasta IS NULL), '[]'::json) AS destinos
      FROM ret
      LEFT JOIN dim_personas per ON per.cuil = ret.cuil
      LEFT JOIN dim_efectores ef ON ef.sigla = ret.efector
      LEFT JOIN LATERAL (SELECT r.codigo_cargo, r.tipo_origen, r.sub_estado FROM dim_cargos r
        WHERE r.cargo_retenido_codigo = ret.codigo_cargo AND r.tipo_origen IN ('R', 'TTR') AND r.estado = 'Vigente' LIMIT 1) rem ON true
      ${texto ? Prisma.sql`WHERE (ret.id_sial_rol ILIKE ${texto} OR ret.cuil ILIKE ${texto} OR per.apellido_nombre ILIKE ${texto} OR ret.codigo_cargo ILIKE ${texto})` : Prisma.empty}
    )`
  const filtro = q.estado === 'con_suplente' ? Prisma.sql`WHERE json_array_length(suplentes) > 0`
    : q.estado === 'sin_suplente' ? Prisma.sql`WHERE json_array_length(suplentes) = 0`
    : q.estado === 'sin_destino' ? Prisma.sql`WHERE json_array_length(destinos) = 0`
    : Prisma.empty
  const [rows, conteo] = await Promise.all([
    prisma.$queryRaw<(FilaRetencion & { total: number })[]>(Prisma.sql`${base}
      SELECT id_sial_rol AS "idSialRol", cuil, apellido_nombre AS "apellidoNombre", codigo_cargo AS "codigoCargo",
        literal_puesto AS "literalPuesto", especialidad, codigo_registro AS "codigoRegistro", efector, efector_nombre AS "efectorNombre",
        fecha_desde AS desde, puesto_hasta AS "puestoHasta", doc AS "docRetencion",
        reemplazo, reemplazo_tipo AS "reemplazoTipo", reemplazo_estado AS "reemplazoEstado", suplentes, destinos,
        count(*) OVER ()::int AS total
      FROM x ${filtro}
      ORDER BY efector NULLS LAST, apellido_nombre NULLS LAST, id_sial_rol
      LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`),
    prisma.$queryRaw<{ todas: number; con_suplente: number; sin_suplente: number; sin_destino: number }[]>(Prisma.sql`${base}
      SELECT count(*)::int AS todas,
        count(*) FILTER (WHERE json_array_length(suplentes) > 0)::int AS con_suplente,
        count(*) FILTER (WHERE json_array_length(suplentes) = 0)::int AS sin_suplente,
        count(*) FILTER (WHERE json_array_length(destinos) = 0)::int AS sin_destino
      FROM x`),
  ])
  const total = rows[0]?.total ?? 0
  const c = conteo[0]
  return {
    rows: rows.map(({ total: _t, ...r }) => r),
    total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit),
    conteos: { todas: c?.todas ?? 0, conSuplente: c?.con_suplente ?? 0, sinSuplente: c?.sin_suplente ?? 0, sinDestino: c?.sin_destino ?? 0 },
  }
}

// ─── Puestos del padrón vigente sin cargo ────────────────────────────────────
// Puestos del último padrón de Cargos Salud que no tienen una actividad abierta con un
// código de cargo existente en dim_cargos: el sistema todavía no les asignó cargo.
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
  puestoDesde: Date | null
  docRespaldAlta: string | null
  cuil: string | null
  apellidoNombre: string | null
  codigoCargo: string | null
  actividadDesde: Date | null
  motivo: MotivoSinCargo
}

/** Búsqueda por nombre de la persona, documento de alta, id_sial_rol o CUIL (4+ dígitos). */
function busqueda(buscar: string | undefined): Prisma.Sql {
  if (!buscar) return Prisma.empty
  const texto = `%${buscar}%`
  const digitos = buscar.replace(/\D/g, '')
  const porCuil = digitos.length >= 4 ? Prisma.sql`OR a.cuil LIKE ${`%${digitos}%`}` : Prisma.empty
  return Prisma.sql`AND (
    pu.doc_respald_alta ILIKE ${texto}
    OR pu.id_sial_rol ILIKE ${texto}
    OR EXISTS (
      SELECT 1 FROM dim_actividad_hechos a LEFT JOIN dim_personas p ON p.cuil = a.cuil
      WHERE a.id_sial_rol = pu.id_sial_rol AND a.fecha_hasta IS NULL
        AND (p.apellido_nombre ILIKE ${texto} ${porCuil})))`
}

export async function getPuestosSinCargoService(q: PaginadoQuery) {
  const filtros = Prisma.sql`
    ${q.efector ? Prisma.sql`AND pu.efector = ${q.efector}` : Prisma.empty}
    ${q.codigoRegistro ? Prisma.sql`AND pu.codigo_registro = ${q.codigoRegistro}` : Prisma.empty}
    ${busqueda(q.buscar)}`
  const base = Prisma.sql`
    FROM dim_puestos pu
    WHERE pu.padron_exist = (SELECT max(padron_exist) FROM dim_puestos)
      -- Solo puestos vigentes del último padrón (sin fecha de fin o con fin desde el corte en adelante).
      AND (pu.puesto_hasta IS NULL OR pu.puesto_hasta >= pu.padron_exist)
      AND NOT EXISTS (
        SELECT 1 FROM dim_actividad_hechos a JOIN dim_cargos c ON c.codigo_cargo = a.codigo_cargo
        WHERE a.id_sial_rol = pu.id_sial_rol AND a.fecha_hasta IS NULL AND c.estado IS DISTINCT FROM 'No vigente')
      -- Un puesto que figura en Bajas SIAL y ya no tiene actividad abierta no está vigente (SIAL lo dejó en el padrón).
      AND NOT (pu.bajas_exist IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM dim_actividad_hechos a WHERE a.id_sial_rol = pu.id_sial_rol AND a.fecha_hasta IS NULL))
      AND pu.codigo_registro IN (SELECT codigo_registro FROM dim_gestionables WHERE activo)
      ${filtros}`
  // Son pocos cientos: se traen todos, se deja solo lo que gestionamos y se pagina en memoria.
  const todas = await prisma.$queryRaw<FilaPuestoSinCargo[]>(Prisma.sql`
      SELECT pu.id_sial_rol AS "idSialRol", pu.literal_puesto AS "literalPuesto", pu.especialidad,
             pu.codigo_registro AS "codigoRegistro", ca.lit_cod_reg AS "litCodReg",
             pu.efector, ef.nombre AS "efectorNombre", pu.situacion_revista AS "situacionRevista",
             pu.puesto_desde AS "puestoDesde", pu.doc_respald_alta AS "docRespaldAlta",
             act.cuil, per.apellido_nombre AS "apellidoNombre", act.codigo_cargo AS "codigoCargo",
             act.fecha_desde AS "actividadDesde",
             CASE WHEN act.id_sial_rol IS NULL THEN 'sin_actividad'
                  WHEN act.codigo_cargo IS NULL THEN 'sin_codigo'
                  WHEN EXISTS (SELECT 1 FROM dim_cargos c WHERE c.codigo_cargo = act.codigo_cargo) THEN 'cargo_no_vigente'
                  ELSE 'codigo_inexistente' END AS motivo
      FROM (
        SELECT pu.* ${base}
      ) pu
      LEFT JOIN LATERAL (
        SELECT a.id_sial_rol, a.cuil, a.codigo_cargo, a.fecha_desde FROM dim_actividad_hechos a
        WHERE a.id_sial_rol = pu.id_sial_rol AND a.fecha_hasta IS NULL
        ORDER BY a.fecha_desde DESC LIMIT 1) act ON true
      LEFT JOIN dim_carreras ca ON ca.codigo_registro = pu.codigo_registro
      LEFT JOIN dim_efectores ef ON ef.sigla = pu.efector
      LEFT JOIN dim_personas per ON per.cuil = act.cuil
      ORDER BY pu.efector NULLS LAST, pu.codigo_registro, pu.id_sial_rol`)
  // Mismo criterio que la carga semanal: el CR 83 solo se gestiona en los puestos del Anexo II.
  const clasif = await clasificarGestionablesBulk(
    todas.map((r) => ({ id: r.idSialRol, codigoRegistro: r.codigoRegistro, literalPuesto: r.literalPuesto })),
  )
  const gestionadas = todas.filter((r) => clasif.get(r.idSialRol))
  const total = gestionadas.length
  const pagina = gestionadas.slice((q.page - 1) * q.limit, q.page * q.limit)
  const sugerencias = await sugerirConcursosParaPuestos(pagina.map((r) => r.idSialRol))
  const rows = pagina.map((r) => ({ ...r, sugerencias: sugerencias.get(r.idSialRol) ?? [] }))
  return { rows, total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit) }
}

// ─── Sugerencia de concurso para un puesto nuevo sin cargo ──────────────────────────────────────────────────────────
// Clave de un documento para comparar la resolución de alta del padrón (RESOL/4927/MSGC/2026) con la de designación
// del concurso (RESOL-2026-4927-GCABA-MSGC): número/organismo/año.
const claveDoc = (col: Prisma.Sql) => Prisma.sql`(CASE
  WHEN upper(${col}) ~ '^[A-Z]+-[0-9]{4}-[0-9]+-' THEN regexp_replace(upper(trim(${col})), '^[A-Z]+-([0-9]{4})-0*([0-9]+)-(GCABA-)?([A-Z]+).*$', '\\2/\\4/\\1')
  WHEN upper(${col}) ~ '^[A-Z]+/[0-9]+/' THEN regexp_replace(upper(trim(${col})), '^[A-Z]+/0*([0-9]+)/([A-Z]+)/([0-9]{4}).*$', '\\1/\\2/\\3')
  ELSE upper(trim(${col})) END)`

export interface SugerenciaConcurso {
  concursoId: string
  tipo: string
  etapa: number | null
  estado: string
  codigoCargo: string | null
  puesto: string | null
  especialidad: string | null
  efector: string
  /** Expediente del concurso (EE de concurso) y de la baja o ampliación que lo originó. */
  eeConcurso: string | null
  eeBaja: string | null
  /** Por qué se sugiere: resolucion (la del alta coincide con la de designación), designado (es la persona designada), perfil (mismo efector, carrera y puesto). */
  motivos: ('resolucion' | 'designado' | 'perfil' | 'especialidad')[]
  puntaje: number
}

/**
 * Concursos a los que posiblemente fue designada la persona de cada puesto: la resolución de alta del padrón coincide
 * con la de designación del concurso, la persona es la designada, o el concurso es del mismo efector, carrera y puesto
 * y ya está en la designación (etapa 4 o 5). Solo concursos no suspendidos cuyo cargo está libre. Hasta 3 por puesto.
 */
export async function sugerirConcursosParaPuestos(roles: string[]): Promise<Map<string, SugerenciaConcurso[]>> {
  const out = new Map<string, SugerenciaConcurso[]>()
  if (!roles.length) return out
  const filas = await prisma.$queryRaw<{
    id_sial_rol: string; concurso_id: string; tipo: string; etapa: number | null; estado: string; codigo_cargo: string | null
    puesto: string | null; especialidad: string | null; efector: string; ee_concurso: string | null; ee_baja: string | null
    m_res: boolean; m_des: boolean; m_perfil: boolean; m_esp: boolean
  }[]>(Prisma.sql`
    WITH p AS (
      SELECT pu.id_sial_rol, pu.efector, ltrim(pu.codigo_registro, '0') AS cr, lower(unaccent(pu.literal_puesto)) AS puesto,
             lower(unaccent(coalesce(pu.especialidad, ''))) AS esp, ${claveDoc(Prisma.sql`pu.doc_respald_alta`)} AS doc,
             (SELECT a.cuil FROM dim_actividad_hechos a WHERE a.id_sial_rol = pu.id_sial_rol AND a.fecha_hasta IS NULL LIMIT 1) AS cuil
      FROM dim_puestos pu WHERE pu.id_sial_rol IN (${Prisma.join(roles)})
    ), c AS (
      SELECT co.id, co.tipo::text AS tipo, co.etapa, co.estado::text AS estado, co.codigo_cargo, co.efector, ltrim(co.codigo_registro, '0') AS cr,
             t.nombre AS puesto, e.nombre AS especialidad,
             COALESCE(NULLIF(co.ee_concurso, ''), k.expediente_concurso) AS ee_concurso, co.ee_baja,
             ${claveDoc(Prisma.sql`coalesce(h.resolucion_designacion, k.resolucion_designacion)`)} AS doc,
             COALESCE(ph.cuil, h.designado_ref_cuil, pk.cuil, k.designado_ref_cuil) AS cuil
      FROM dim_concurso co
      LEFT JOIN dim_concurso_cph h ON h.concurso_id = co.id LEFT JOIN personas ph ON ph.id = h.persona_designada_id
      LEFT JOIN dim_concurso_ceetps k ON k.concurso_id = co.id LEFT JOIN personas pk ON pk.id = k.persona_designada_id
      LEFT JOIN dim_tipos_cargos t ON t.id = co.tipo_cargo_id
      LEFT JOIN dim_especialidades e ON e.id = co.especialidad_id
      WHERE co.estado::text <> 'suspendido' AND co.codigo_cargo IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = co.codigo_cargo AND o.fecha_hasta IS NULL)
    )
    SELECT p.id_sial_rol, c.id::text AS concurso_id, c.tipo, c.etapa, c.estado, c.codigo_cargo, c.puesto, c.especialidad, c.efector,
           c.ee_concurso, c.ee_baja,
           (p.doc IS NOT NULL AND c.doc IS NOT NULL AND p.doc = c.doc) AS m_res,
           (p.cuil IS NOT NULL AND c.cuil = p.cuil) AS m_des,
           (c.efector = p.efector AND c.cr = p.cr AND lower(unaccent(coalesce(c.puesto, ''))) = p.puesto) AS m_perfil,
           (lower(unaccent(coalesce(c.especialidad, ''))) = p.esp AND p.esp <> '') AS m_esp
    FROM p JOIN c ON (p.doc IS NOT NULL AND c.doc = p.doc)
      OR (p.cuil IS NOT NULL AND c.cuil = p.cuil)
      OR (c.efector = p.efector AND c.cr = p.cr AND lower(unaccent(coalesce(c.puesto, ''))) = p.puesto
          AND c.estado IN ('activo', 'autorizado') AND coalesce(c.etapa, 1) >= 4)`)
  for (const f of filas) {
    const motivos: SugerenciaConcurso['motivos'] = []
    if (f.m_res) motivos.push('resolucion')
    if (f.m_des) motivos.push('designado')
    if (f.m_perfil) motivos.push('perfil')
    if (f.m_esp) motivos.push('especialidad')
    const puntaje = (f.m_res ? 100 : 0) + (f.m_des ? 100 : 0) + (f.m_perfil ? 30 : 0) + (f.m_esp ? 10 : 0) + (f.etapa ?? 0)
    const lista = out.get(f.id_sial_rol) ?? []
    lista.push({
      concursoId: f.concurso_id, tipo: f.tipo, etapa: f.etapa, estado: f.estado, codigoCargo: f.codigo_cargo,
      puesto: f.puesto, especialidad: f.especialidad, efector: f.efector, eeConcurso: f.ee_concurso, eeBaja: f.ee_baja, motivos, puntaje,
    })
    out.set(f.id_sial_rol, lista)
  }
  for (const [k, l] of out) out.set(k, l.sort((a, b) => b.puntaje - a.puntaje).slice(0, 3))
  return out
}

/**
 * Asigna el puesto nuevo (actividad abierta sin código) al cargo del concurso sugerido: la actividad toma el código,
 * el cargo queda Vigente / Ocupado, el concurso se finaliza y la incidencia de puesto nuevo se resuelve (misma regla
 * que la carga semanal para el designado que ya está en el padrón).
 */
export async function asignarPuestoAConcursoService(idSialRol: string, concursoId: string) {
  const co = await prisma.dimConcurso.findUnique({ where: { id: concursoId }, select: { codigoCargo: true, estado: true } })
  if (!co?.codigoCargo) throw AppError.notFound('Concurso no encontrado o sin cargo')
  if (co.estado === 'suspendido') throw AppError.badRequest('El concurso está suspendido')
  const act = await prisma.dimActividadHechos.findFirst({ where: { idSialRol, fechaHasta: null, codigoCargo: null }, select: { id: true } })
  if (!act) throw AppError.conflict('El puesto no tiene una actividad abierta sin código de cargo')
  const { aplicarDesignadosOcupanCargo } = await import('../carga-semanal/procesadores/designadoOcupaCargo.js')
  const n = await prisma.$transaction((tx) =>
    aplicarDesignadosOcupanCargo([{ concursoId, codigoCargo: co.codigoCargo!, actividadId: act.id, idSialRol }], tx as never))
  if (!n) throw AppError.conflict(`El cargo ${co.codigoCargo} ya tiene ocupante`)
  return { codigoCargo: co.codigoCargo }
}

// ─── Bajas sin concurso ───────────────────────────────────────────────────────
// Incidencias 'baja_gestionable' pendientes. El cargo de la baja es el de la incidencia o, si no lo tiene, el de la
// última actividad con código del rol. La fecha de baja es la última fecha de fin de su actividad (o del puesto).
// - con_cargo: el cargo está vacante, sin concurso abierto y no está No vigente → la acción es pasarlo a No vigente.
// - sin_cargo: no hay cargo identificado (solo se informan).
// Las bajas cuyo cargo ya tiene concurso abierto, ya lo ocupa otra persona o ya está No vigente no se listan.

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
  fechaBaja: Date | null
  docRespBaja: string | null
  motivoBaja: string | null
}

const SQL_BAJAS_BASE = (q: Pick<BajasSinConcursoQuery, 'efector' | 'codigoRegistro'>) => Prisma.sql`
  SELECT i.id, i.id_sial_rol, i.codigo_registro, i.efector, i.literal_puesto, i.especialidad, i.cuil,
    COALESCE(i.codigo_cargo, (SELECT a.codigo_cargo FROM dim_actividad_hechos a
      WHERE a.id_sial_rol = i.id_sial_rol AND a.codigo_cargo IS NOT NULL ORDER BY a.fecha_desde DESC LIMIT 1)) AS codigo_cargo,
    COALESCE((SELECT max(a.fecha_hasta) FROM dim_actividad_hechos a WHERE a.id_sial_rol = i.id_sial_rol), p.puesto_hasta) AS fecha_baja,
    p.doc_resp_baja, p.motivo_baja
  FROM dim_incidencias i
  LEFT JOIN dim_puestos p ON p.id_sial_rol = i.id_sial_rol
  WHERE i.tipo = 'baja_gestionable' AND i.estado = 'pendiente'
    ${q.efector ? Prisma.sql`AND i.efector = ${q.efector}` : Prisma.empty}
    ${q.codigoRegistro ? Prisma.sql`AND i.codigo_registro = ${q.codigoRegistro}` : Prisma.empty}`

const SQL_CARGO_LIBRE = Prisma.sql`
  g.codigo_cargo IS NOT NULL AND g.estado IS DISTINCT FROM 'No vigente'
  AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = g.codigo_cargo AND o.fecha_hasta IS NULL)
  AND NOT EXISTS (SELECT 1 FROM dim_concurso k WHERE k.codigo_cargo = g.codigo_cargo AND k.estado::text IN ('no_iniciado', 'autorizado', 'activo'))`

export async function getBajasSinConcursoService(q: BajasSinConcursoQuery) {
  const texto = q.buscar ? `%${q.buscar}%` : null
  const buscar = texto
    ? Prisma.sql`AND (b.id_sial_rol ILIKE ${texto} OR b.codigo_cargo ILIKE ${texto} OR per.apellido_nombre ILIKE ${texto} OR b.cuil ILIKE ${texto})`
    : Prisma.empty
  const desde = new Date(`${q.desde}T00:00:00Z`)
  const cuerpo = Prisma.sql`
    FROM (${SQL_BAJAS_BASE(q)}) b
    LEFT JOIN dim_cargos g ON g.codigo_cargo = b.codigo_cargo
    LEFT JOIN dim_personas per ON per.cuil = b.cuil
    LEFT JOIN dim_efectores ef ON ef.sigla = b.efector
    WHERE b.fecha_baja >= ${desde} ${buscar}`
  const filtro = q.subtipo === 'con_cargo' ? Prisma.sql`AND ${SQL_CARGO_LIBRE}` : Prisma.sql`AND g.codigo_cargo IS NULL`
  const [rows, conteo] = await Promise.all([
    prisma.$queryRaw<(FilaBajaSinConcurso & { total: number })[]>(Prisma.sql`
      SELECT b.id, b.id_sial_rol AS "idSialRol", b.codigo_registro AS "codigoRegistro", b.efector, ef.nombre AS "efectorNombre",
        b.literal_puesto AS "literalPuesto", b.especialidad, b.cuil, per.apellido_nombre AS "apellidoNombre",
        g.codigo_cargo AS "codigoCargo", g.estado AS "estadoCargo", g.sub_estado AS "subEstadoCargo",
        b.fecha_baja AS "fechaBaja", b.doc_resp_baja AS "docRespBaja", b.motivo_baja AS "motivoBaja",
        count(*) OVER ()::int AS total
      ${cuerpo} ${filtro}
      ORDER BY b.fecha_baja DESC NULLS LAST, b.efector, b.id_sial_rol
      LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`),
    prisma.$queryRaw<{ con_cargo: number; sin_cargo: number }[]>(Prisma.sql`
      SELECT count(*) FILTER (WHERE ${SQL_CARGO_LIBRE})::int AS con_cargo,
             count(*) FILTER (WHERE g.codigo_cargo IS NULL)::int AS sin_cargo
      ${cuerpo}`),
  ])
  const total = rows[0]?.total ?? 0
  return {
    rows: rows.map(({ total: _t, ...r }) => r),
    total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit),
    conteos: { conCargo: conteo[0]?.con_cargo ?? 0, sinCargo: conteo[0]?.sin_cargo ?? 0 },
  }
}

/** Los dos totales de la pestaña y, para las bajas con cargo libre, cuántas hay por código de registro. */
export async function contarBajasSinConcursoService(q: BajasSinConcursoQuery) {
  const cuerpo = Prisma.sql`
    FROM (${SQL_BAJAS_BASE(q)}) b
    LEFT JOIN dim_cargos g ON g.codigo_cargo = b.codigo_cargo
    WHERE b.fecha_baja >= ${new Date(`${q.desde}T00:00:00Z`)}`
  const [conteo, porCarrera] = await Promise.all([
    prisma.$queryRaw<{ con_cargo: number; sin_cargo: number }[]>(Prisma.sql`
      SELECT count(*) FILTER (WHERE ${SQL_CARGO_LIBRE})::int AS con_cargo,
             count(*) FILTER (WHERE g.codigo_cargo IS NULL)::int AS sin_cargo
      ${cuerpo}`),
    prisma.$queryRaw<{ codigoRegistro: string | null; total: number }[]>(Prisma.sql`
      SELECT b.codigo_registro AS "codigoRegistro", count(*)::int AS total
      ${cuerpo} AND ${SQL_CARGO_LIBRE}
      GROUP BY 1 ORDER BY 2 DESC`),
  ])
  return { conCargo: conteo[0]?.con_cargo ?? 0, sinCargo: conteo[0]?.sin_cargo ?? 0, porCarrera }
}

/** Pasa a No vigente el cargo de cada baja (vacante y sin concurso abierto) y resuelve la incidencia. */
export async function bajasANoVigenteService(ids: string[]) {
  return prisma.$transaction(async (tx) => {
    const filas = await tx.$queryRaw<{ id: string; codigo_cargo: string | null }[]>(Prisma.sql`
      SELECT b.id, g.codigo_cargo FROM (${SQL_BAJAS_BASE({})}) b
      LEFT JOIN dim_cargos g ON g.codigo_cargo = b.codigo_cargo AND ${SQL_CARGO_LIBRE}
      WHERE b.id = ANY(${ids}::uuid[])`)
    const aplicables = filas.filter((f): f is { id: string; codigo_cargo: string } => !!f.codigo_cargo)
    const omitidas = ids.filter((id) => !aplicables.some((a) => a.id === id))
    for (const f of aplicables) {
      await tx.dimCargos.update({ where: { codigoCargo: f.codigo_cargo }, data: { estado: DIM_CARGO_ESTADO.NO_VIGENTE, subEstado: null } })
      await tx.dimIncidencia.update({
        where: { id: f.id },
        data: { estado: 'resuelta', codigoCargo: f.codigo_cargo, resolucion: `Baja sin concurso: el cargo ${f.codigo_cargo} pasó a No vigente` },
      })
    }
    return { aplicadas: aplicables.length, cargos: aplicables.map((a) => a.codigo_cargo), omitidas }
  })
}

/** Datos del puesto de una baja sin cargo para crearle el cargo (prefijo según los criterios MSGC). */
async function datosCargoDeBaja(db: Prisma.TransactionClient | typeof prisma, id: string) {
  const inc = await db.dimIncidencia.findUnique({ where: { id } })
  if (!inc || inc.tipo !== 'baja_gestionable') throw AppError.notFound('Baja no encontrada')
  if (inc.estado !== 'pendiente') throw AppError.badRequest('La baja ya no está pendiente')
  const p = inc.idSialRol ? await db.dimPuestos.findUnique({ where: { idSialRol: inc.idSialRol } }) : null
  const cr = p?.codigoRegistro ?? inc.codigoRegistro
  const literal = p?.literalPuesto ?? inc.literalPuesto
  const especialidad = p?.especialidad ?? inc.especialidad
  const efector = (p?.hospitalSigla ?? inc.efector)?.toUpperCase() ?? null
  return { inc, cr, literal, especialidad, efector, prefijo: prefijoPropuesta(cr, literal, especialidad) }
}

/** Especialidades que admite el puesto del cargo (catálogo) y la que ya trae la baja, si coincide con alguna. */
async function especialidadesDeLaBaja(db: Db, cr: string, literal: string | null | undefined, especialidad: string | null | undefined) {
  const [tipos, esps] = await Promise.all([
    db.dimTiposCargos.findMany({ select: { id: true, codigoRegistro: true, nombre: true } }),
    db.dimEspecialidades.findMany({ where: { activo: true }, select: { id: true, tipoCargoid: true, nombre: true } }),
  ])
  const cat = crearCatalogos(tipos as never, esps as never)
  const tipoCargoid = cat.resolverTipoCargoId(cr, literal)
  const opciones = tipoCargoid ? esps.filter((e) => e.tipoCargoid === tipoCargoid).map((e) => ({ id: e.id, nombre: e.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : []
  const resuelta = tipoCargoid ? cat.resolverEspecialidadId(tipoCargoid, especialidad) : null
  return { tipoCargoid, opciones, especialidadId: resuelta }
}
/** Carrera 37 (CPH): el cargo no puede quedar sin especialidad si el puesto tiene catálogo. */
const requiereEspecialidad = (cr: string, opciones: unknown[]) => cr === '37' && opciones.length > 0
/** Vista previa: con qué prefijo y datos se crearía el cargo de la baja. */
export async function previewCargoDeBajaService(id: string) {
  const d = await datosCargoDeBaja(prisma, id)
  const e = await especialidadesDeLaBaja(prisma, d.cr, d.literal, d.especialidad)
  return {
    prefijo: d.prefijo, codigoRegistro: d.cr, literalPuesto: d.literal, especialidad: d.especialidad, efector: d.efector,
    opcionesEspecialidad: e.opciones, especialidadId: e.especialidadId, requiereEspecialidad: requiereEspecialidad(d.cr, e.opciones),
  }
}

/**
 * Crea el cargo de una baja que no lo tenía (En validación / Vacante, para usarlo en un alta por baja). El código
 * queda en la incidencia, en las actividades cerradas sin código del rol y en el mapeo; la baja pasa a "Con cargo".
 */
export async function crearCargoDeBajaService(id: string, especialidadElegidaId?: number | null) {
  return prisma.$transaction(async (tx) => {
    const d = await datosCargoDeBaja(tx, id)
    if (!d.prefijo) throw AppError.badRequest(`No hay regla de código de cargo para la carrera ${d.cr} y el puesto "${d.literal}"`)
    if (d.inc.codigoCargo) throw AppError.conflict(`La baja ya tiene el cargo ${d.inc.codigoCargo}`)
    const rol = d.inc.idSialRol
    if (rol) {
      const conCodigo = await tx.dimActividadHechos.findFirst({ where: { idSialRol: rol, codigoCargo: { not: null } }, select: { codigoCargo: true } })
      if (conCodigo?.codigoCargo) throw AppError.conflict(`El rol ya tiene el cargo ${conCodigo.codigoCargo}`)
    }
    const [tipos, esps] = await Promise.all([
      tx.dimTiposCargos.findMany({ select: { id: true, codigoRegistro: true, nombre: true } }),
      tx.dimEspecialidades.findMany({ select: { id: true, tipoCargoid: true, nombre: true } }),
    ])
    const cat = crearCatalogos(tipos as never, esps as never)
    const tipoCargoid = cat.resolverTipoCargoId(d.cr, d.literal)
    // Especialidad: la elegida, o la que ya trae la baja. En CPH es obligatoria cuando el puesto tiene catálogo.
    const delPuesto = tipoCargoid ? esps.filter((e) => e.tipoCargoid === tipoCargoid) : []
    const elegida = especialidadElegidaId ? delPuesto.find((e) => e.id === especialidadElegidaId) : undefined
    if (especialidadElegidaId && !elegida) throw AppError.badRequest('La especialidad elegida no corresponde al puesto del cargo')
    const especialidadIdFinal = elegida?.id ?? (tipoCargoid ? cat.resolverEspecialidadId(tipoCargoid, d.especialidad) : null)
    if (!especialidadIdFinal && requiereEspecialidad(d.cr, delPuesto)) {
      throw AppError.badRequest('Los cargos CPH necesitan especialidad: elegila antes de crear el cargo')
    }
    const nombreEspecialidad = delPuesto.find((e) => e.id === especialidadIdFinal)?.nombre ?? d.especialidad ?? null
    const codigoCargo = await siguienteCodigoCargoDim(d.prefijo, tx)
    await tx.dimCargos.create({
      data: {
        codigoCargo, codigoRegistro: d.cr, tipoCargoid,
        especialidadId: especialidadIdFinal,
        efector: d.efector, estado: DIM_CARGO_ESTADO.EN_VALIDACION, subEstado: 'Vacante', modalidad: modalidadPorCodigo(codigoCargo),
        literalPuestoLegacy: d.literal?.slice(0, 150) ?? null, especialidadLegacy: nombreEspecialidad,
      },
    })
    if (rol) {
      await tx.dimActividadHechos.updateMany({ where: { idSialRol: rol, codigoCargo: null, fechaHasta: { not: null } }, data: { codigoCargo } })
      await tx.dimMapeoCargo.create({ data: { codigoCargo, idSialRol: rol, fuente: 'incidencia_baja' } })
    }
    await tx.dimIncidencia.update({ where: { id }, data: { codigoCargo } })
    return { codigoCargo }
  })
}

// ─── B-17: Alta por Baja con concurso (solo tablas dim_*) ─────────────────────

export async function guardarBorradorDimService(body: BorradorAltaPorBajaBody, id?: string) {
  const data = {
    codigoCargo:           body.codigoCargo,
    motivoOrigen:          body.motivoConcurso,
    eeBaja:                body.eeBaja ?? null,
    observaciones:         [body.motivo, body.observaciones].filter(Boolean).join(' — ') || null,
    estado:                'borrador' as const,
    // extras que viven en el padre dim_concurso
    docRespaldatoria:      body.docRespaldatoria ?? null,
    fechaPaseParalelo:     body.fechaPaseParalelo ? new Date(body.fechaPaseParalelo) : null,
    partidaPresupuestaria: body.partida ?? null,
    cargaHoraria:          body.cargaHoraria ?? null,
    tipoBaja:              body.tipoBaja ?? null,
    ...(body.fechaBaja && { fechaBajaManual: new Date(body.fechaBaja) }),
  }
  if (id) {
    const existing = await prisma.dimConcurso.findUnique({ where: { id }, select: { id: true, estado: true } })
    if (!existing) throw AppError.notFound('Borrador no encontrado')
    if (existing.estado !== 'borrador') throw AppError.badRequest('Solo se pueden editar borradores')
    return prisma.dimConcurso.update({ where: { id }, data })
  }
  // Resolver efector y codigoRegistro desde dim_cargos para crear el registro
  const cargo = await prisma.dimCargos.findUnique({
    where:  { codigoCargo: body.codigoCargo },
    select: { efector: true, codigoRegistro: true },
  })
  if (!cargo) throw AppError.notFound(`Cargo ${body.codigoCargo} no encontrado en dim_cargos`)
  return prisma.dimConcurso.create({
    data: {
      ...data,
      tipo:           'cph',   // placeholder; se resuelve al confirmar
      efector:        cargo.efector ?? '',
      codigoRegistro: cargo.codigoRegistro ?? '',
    },
  })
}

/** Crea el suplente SG de un cargo de guardia CPH-G (mismo efector, puesto y especialidad en la carrera 23). */
export async function crearSuplenteGuardiaTx(tx: Prisma.TransactionClient, codigoGuardia: string, motivo: string): Promise<string> {
  if (motivo !== 'cobertura_dotacion') throw AppError.badRequest('El suplente de guardia se crea solo en una cobertura de dotación')
  if (!codigoGuardia.startsWith('CPH-G-')) throw AppError.badRequest('Elegí un cargo de guardia (CPH-G) para crear su suplente')
  const guardia = await tx.dimCargos.findUnique({
    where: { codigoCargo: codigoGuardia },
    include: { dimTipoCargo: { select: { nombre: true } }, dimEspecialidad: { select: { nombre: true } } },
  })
  if (!guardia || guardia.estado === DIM_CARGO_ESTADO.NO_VIGENTE) throw AppError.notFound(`Cargo de guardia ${codigoGuardia} no encontrado`)
  const ya = await tx.dimCargos.findFirst({ where: { cargoGuardiaCodigo: codigoGuardia }, select: { codigoCargo: true } })
  if (ya) throw AppError.conflict(`${codigoGuardia} ya tiene su suplente de guardia (${ya.codigoCargo})`)
  // Puesto y especialidad equivalentes en la carrera 23.
  const tipo = guardia.dimTipoCargo?.nombre
    ? await tx.dimTiposCargos.findFirst({ where: { codigoRegistro: '23', nombre: { equals: guardia.dimTipoCargo.nombre, mode: 'insensitive' } }, select: { id: true } })
    : null
  if (!tipo) throw AppError.badRequest(`No hay un puesto "${guardia.dimTipoCargo?.nombre ?? '—'}" en la carrera 23 (suplentes de guardia)`)
  const esp = guardia.dimEspecialidad?.nombre
    ? await tx.dimEspecialidades.findFirst({ where: { tipoCargoid: tipo.id, nombre: { equals: guardia.dimEspecialidad.nombre, mode: 'insensitive' } }, select: { id: true } })
    : null
  const codigo = await siguienteCodigoCargoDim('SG', tx)
  await tx.dimCargos.create({
    data: {
      codigoCargo: codigo, codigoRegistro: '23', tipoCargoid: tipo.id, especialidadId: esp?.id ?? null,
      efector: guardia.efector, estado: DIM_CARGO_ESTADO.EN_VALIDACION, subEstado: 'Vacante', cargoGuardiaCodigo: codigoGuardia,
    },
  })
  return codigo
}

export async function altaPorBajaService(body: AltaPorBajaBody, usuarioId: string | null = null) {
  return prisma.$transaction(async (tx) => {
    const observaciones = [body.motivo, body.observaciones].filter(Boolean).join(' — ') || undefined
    const extras = {
      docRespaldatoria:      body.docRespaldatoria,
      fechaPaseParalelo:     body.fechaPaseParalelo ? new Date(body.fechaPaseParalelo) : undefined,
      partidaPresupuestaria: body.partida,
      cargaHoraria:          body.cargaHoraria,
      tipoBaja:              body.tipoBaja,
    }
    // B-16: retención de cargo. Se crea el remplazante R- (cadena + actividad retenida) y el concurso
    // va sobre ese cargo nuevo; el cargo retenido no cambia de código.
    let codigoCargo = body.codigoCargo
    // Suplente de guardia (carrera 23): la única carrera en la que la cobertura crea el cargo. Se elige el cargo de
    // guardia CPH-G y se crea su suplente SG (uno por cargo de guardia); el concurso va sobre el SG.
    if (body.crearSuplenteGuardia) codigoCargo = await crearSuplenteGuardiaTx(tx, body.codigoCargo, body.motivoConcurso)
    // Las jefaturas ENF-J / TEC-J / SGAII-J / EG-J y los cargos EG no se concursan: se concursa el cargo base del jefe.
    if (body.motivoConcurso !== 'retencion_de_cargo' && esCargoNoConcursable(codigoCargo)) {
      const base = await tx.dimActividadHechos.findFirst({
        where: { codigoCargo, codigoCargoBase: { not: null } },
        orderBy: [{ fechaHasta: { sort: 'desc', nulls: 'first' } }, { fechaDesde: 'desc' }],
        select: { codigoCargoBase: true },
      })
      throw AppError.badRequest(`${codigoCargo} no se concursa${base?.codigoCargoBase ? `: se concursa su cargo base ${base.codigoCargoBase}` : ''}`)
    }
    if (body.motivoConcurso === 'retencion_de_cargo') {
      if (!body.docRespaldatoria) throw AppError.badRequest('El documento de respaldo es obligatorio para una retención de cargo')
      const { remplazante } = await registrarRetencionTx(tx, {
        codigoCargo:   body.codigoCargo,
        srDocRespaldo: body.docRespaldatoria,
        srComentario:  observaciones,
        periodoDesde:  body.periodoDesde,
        periodoHasta:  body.periodoHasta,
      })
      codigoCargo = remplazante.codigoCargo
    } else {
      const abierto = await tx.dimConcurso.findFirst({
        where:  { codigoCargo, estado: { not: 'finalizado' } },
        select: { id: true },
      })
      if (abierto) throw AppError.conflict(`El cargo ${codigoCargo} ya tiene un concurso abierto`)
    }
    // Rol de la persona que se fue: el del último ocupante del cargo, el mismo que muestra el buscador del wizard.
    // Con ese rol se reconoce la baja en las cargas semanales y en el Actualizador.
    // El cargo base de una jefatura no tiene actividad propia: su ocupante es el jefe (actividad de la jefatura).
    const ocupante = body.motivoConcurso === 'alta_por_baja'
      ? await tx.dimActividadHechos.findFirst({
          where:   { OR: [{ codigoCargo }, { codigoCargoBase: codigoCargo }] },
          orderBy: [{ fechaHasta: { sort: 'desc', nulls: 'first' } }, { fechaDesde: 'desc' }],
          select:  { idSialRol: true },
        })
      : null
    const concurso = await crearConcursoDimTx(tx, {
      codigoCargo,
      motivoOrigen:  body.motivoConcurso,
      observaciones,
      eeBaja:        body.eeBaja,
      fechaBaja:     new Date(body.fechaBaja),
      extras:        { ...extras, idSialRolBaja: ocupante?.idSialRol },
    })
    // Documento de inicio del concurso, en la misma transacción: si falla el insert no queda concurso.
    // alta por baja = EE de la baja; retención = documento de respaldo; cobertura = documento de alta del puesto.
    // 'nuevo_cargo' no es del wizard: no genera gestión.
    const tipo = body.motivoConcurso
    if (tipo !== 'nuevo_cargo') {
      await registrarGestionConcursoTx(tx, {
        tipo,
        usuarioId,
        concurso,
        documentoOrigen:
          tipo === 'alta_por_baja' ? body.eeBaja ?? null
          : tipo === 'retencion_de_cargo' ? body.docRespaldatoria ?? null
          : await resolverDocRespaldAltaTx(tx, concurso.codigoCargo),
      })
    }
    return concurso
  }, { timeout: 20000 })
}
// Estados del buscador del wizard (vocabulario legacy) → valores de dim_cargos.estado (B-15)
const ESTADO_DIM: Record<string, string> = {
  vigente:            DIM_CARGO_ESTADO.VIGENTE,
  validacion_vacante: DIM_CARGO_ESTADO.EN_VALIDACION,
  no_vigente:         'No vigente',
}

// Filtros de cargo (sigla/carrera) para las queries SQL del buscador
function condCargo(f: { efector?: string; codigoRegistro?: string }): Prisma.Sql[] {
  const cond: Prisma.Sql[] = []
  if (f.efector) cond.push(Prisma.sql`c.efector = ${f.efector}`)
  if (f.codigoRegistro) cond.push(Prisma.sql`c.codigo_registro = ${f.codigoRegistro}`)
  return cond
}

// Texto libre (legacy: id_sial, código, puesto, especialidad). En dim el ID SIAL ROL vive en
// dim_actividad_hechos (cualquier período, también el cerrado de una baja) y el expediente de baja en
// dim_puestos.doc_resp_baja / dim_puestos.doc_resp (por id_sial_rol) y dim_concurso.ee_baja (por cargo).
async function codigosPorTexto(texto: string, f: { efector?: string; codigoRegistro?: string }): Promise<string[]> {
  const like = `%${texto}%`
  const cond = condCargo(f)
  const rows = await prisma.$queryRaw<{ codigo_cargo: string }[]>(Prisma.sql`
    SELECT c.codigo_cargo
    FROM dim_cargos c
    LEFT JOIN dim_tipos_cargos t ON t.id = c.tipo_cargo_id
    LEFT JOIN dim_especialidades e ON e.id = c.especialidad_id
    WHERE ${cond.length ? Prisma.sql`${Prisma.join(cond, ' AND ')} AND` : Prisma.empty} (
         unaccent(c.codigo_cargo) ILIKE unaccent(${like})
      OR unaccent(coalesce(t.nombre, '')) ILIKE unaccent(${like})
      OR unaccent(coalesce(e.nombre, '')) ILIKE unaccent(${like})
      OR EXISTS (
        SELECT 1 FROM dim_actividad_hechos a
        WHERE a.codigo_cargo = c.codigo_cargo
          AND (a.id_sial_rol ILIKE ${like} OR a.id_sial ILIKE ${like}
            OR EXISTS (SELECT 1 FROM dim_puestos pu
                       WHERE pu.id_sial_rol = a.id_sial_rol
                         AND (pu.doc_resp_baja ILIKE ${like} OR pu.doc_resp ILIKE ${like})))
      )
      OR EXISTS (SELECT 1 FROM dim_concurso k WHERE k.codigo_cargo = c.codigo_cargo AND k.ee_baja ILIKE ${like})
    )
    LIMIT ${LOTE_IN}`)
  return rows.map((r) => r.codigo_cargo)
}

// Persona (legacy personaSearch): nombre, CUIL o ID SIAL ROL del ocupante REPRESENTANTE del cargo:
// el actual (fecha_hasta null) o, si no hay, el último período. El DNI se encuentra dentro del CUIL.
async function codigosPorPersona(texto: string, f: { efector?: string; codigoRegistro?: string }): Promise<string[]> {
  const like = `%${texto}%`
  const likeNorm = `%${texto.replace(/-/g, '')}%`
  const cond = condCargo(f)
  const rows = await prisma.$queryRaw<{ codigo_cargo: string }[]>(Prisma.sql`
    WITH representante AS (
      SELECT DISTINCT ON (a.codigo_cargo) a.codigo_cargo, a.cuil, a.id_sial_rol
      FROM dim_actividad_hechos a
      WHERE a.codigo_cargo IS NOT NULL
      ORDER BY a.codigo_cargo, (a.fecha_hasta IS NULL) DESC, a.fecha_hasta DESC NULLS LAST, a.fecha_desde DESC
    )
    SELECT r.codigo_cargo
    FROM representante r
    JOIN dim_cargos c ON c.codigo_cargo = r.codigo_cargo
    LEFT JOIN dim_personas p ON p.cuil = r.cuil
    WHERE ${cond.length ? Prisma.sql`${Prisma.join(cond, ' AND ')} AND` : Prisma.empty} (
         unaccent(coalesce(p.apellido_nombre, '')) ILIKE unaccent(${like})
      OR r.cuil ILIKE ${likeNorm}
      OR r.id_sial_rol ILIKE ${like}
    )
    LIMIT ${LOTE_IN}`)
  return rows.map((r) => r.codigo_cargo)
}

// Situación de revista (legacy: solo la ocupación vigente, comparada normalizada)
async function codigosPorSituacion(situacion: string, f: { efector?: string; codigoRegistro?: string }): Promise<string[]> {
  const cond = condCargo(f)
  const rows = await prisma.$queryRaw<{ codigo_cargo: string }[]>(Prisma.sql`
    SELECT DISTINCT a.codigo_cargo
    FROM dim_actividad_hechos a
    JOIN dim_cargos c ON c.codigo_cargo = a.codigo_cargo
    WHERE ${cond.length ? Prisma.sql`${Prisma.join(cond, ' AND ')} AND` : Prisma.empty}
      a.fecha_hasta IS NULL
      AND lower(unaccent(trim(coalesce(a.situacion_revista, '')))) = ${normalizarSituacionRevista(situacion)}
    LIMIT ${LOTE_IN}`)
  return rows.map((r) => r.codigo_cargo)
}

// Buscador de cargos del wizard Alta por Baja: mismos filtros que el buscador legacy (GET /api/v1/cargos),
// sobre tablas dim_*.

// Prefijos que no se concursan (mismo criterio que esCargoNoConcursable).
const NO_CONCURSABLES = ['ENF-J-', 'TEC-J-', 'SGAII-J-', 'EG-J-', 'EG-']

/** Cargos base de las jefaturas dadas: el que guarda cada actividad de jefatura y el vínculo vivo. */
async function basesDeJefaturas(codigos: string[]): Promise<string[]> {
  const jef = codigos.filter((c) => /^(ENF|TEC|SGAII)-J-/.test(c))
  if (!jef.length) return []
  const rows = await prisma.$queryRaw<{ codigo: string }[]>(Prisma.sql`
    SELECT DISTINCT a.codigo_cargo_base AS codigo FROM dim_actividad_hechos a
    WHERE a.codigo_cargo IN (${Prisma.join(jef)}) AND a.codigo_cargo_base IS NOT NULL
    UNION
    SELECT v.codigo_base FROM dim_ceetps_jefatura_base v WHERE v.codigo_jefatura IN (${Prisma.join(jef)})`)
  return rows.map((r) => r.codigo)
}

/** Filtro de dim_cargos del listado (lo comparten el listado y la exportación de /cargos). */
export async function construirWhereDimCargos(q: Omit<DimCargosQuery, 'page' | 'limit'>): Promise<Prisma.DimCargosWhereInput> {
  const and: Prisma.DimCargosWhereInput[] = []
  const f = { efector: q.efector, codigoRegistro: q.codigoRegistro }
  if (q.efector)        and.push({ efector: q.efector })
  if (q.codigoRegistro) and.push({ codigoRegistro: q.codigoRegistro })
  if (q.codigoCargo) and.push({ codigoCargo: q.codigoCargo })
  if (q.estado === 'todos') {
    // sin filtro de estado: incluye No vigente
  } else if (q.estado) {
    and.push({ estado: { equals: ESTADO_DIM[q.estado] ?? q.estado, mode: 'insensitive' } })
  } else if (!q.codigoCargo) {
    and.push({ estado: { in: [DIM_CARGO_ESTADO.VIGENTE, DIM_CARGO_ESTADO.EN_VALIDACION] } })
  }
  if (q.soloVacantes) and.push({ subEstado: { equals: 'vacante', mode: 'insensitive' } })
  if (q.subEstado)    and.push({ subEstado: { equals: q.subEstado, mode: 'insensitive' } })
  if (q.modalidad)    and.push({ modalidad: { equals: q.modalidad, mode: 'insensitive' } })
  if (q.universo === 'pou') and.push({ modalidad: 'POU' })
  if (q.universo === 'estructura') {
    and.push({ OR: [...[...PREFIJOS_CONDUCCION].map((p) => ({ codigoCargo: { startsWith: `${p}-` } })), { codigoRegistro: { in: [...CR_SIEMPRE_CONDUCCION] } }] })
  }
  if (q.puesto)       and.push({ dimTipoCargo: { nombre: { equals: q.puesto, mode: 'insensitive' } } })
  if (q.especialidad) and.push({ dimEspecialidad: { nombre: { equals: q.especialidad, mode: 'insensitive' } } })
  // Para concursar, una jefatura no concursable que matchea la búsqueda trae en su lugar su cargo base.
  const conBases = async (codigos: string[]) => (q.paraConcurso ? [...codigos, ...await basesDeJefaturas(codigos)] : codigos)
  if (q.search)           and.push({ codigoCargo: { in: await conBases(await codigosPorTexto(q.search, f)) } })
  if (q.personaSearch)    and.push({ codigoCargo: { in: await conBases(await codigosPorPersona(q.personaSearch, f)) } })
  if (q.situacionRevista) and.push({ codigoCargo: { in: await conBases(await codigosPorSituacion(q.situacionRevista, f)) } })
  if (q.paraConcurso) and.push({ NOT: { OR: NO_CONCURSABLES.map((p) => ({ codigoCargo: { startsWith: p } })) } })
  if (q.paraSuplenteGuardia) {
    const conSuplente = await prisma.$queryRaw<{ c: string }[]>(Prisma.sql`SELECT cargo_guardia_codigo AS c FROM dim_cargos WHERE cargo_guardia_codigo IS NOT NULL`)
    and.push({ codigoCargo: { startsWith: 'CPH-G-' } }, { codigoCargo: { notIn: conSuplente.map((x) => x.c) } })
  }
  return and.length ? { AND: and } : {}
}

export async function listDimCargosService(q: DimCargosQuery) {
  const where = await construirWhereDimCargos(q)
  const [cargos, total] = await Promise.all([
    prisma.dimCargos.findMany({
      where,
      orderBy: { codigoCargo: 'asc' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      include: {
        dimCarrera:      { select: { litCodReg: true } },
        dimTipoCargo:    { select: { nombre: true } },
        dimEspecialidad: { select: { nombre: true } },
      },
    }),
    prisma.dimCargos.count({ where }),
  ])

  const codigos = cargos.map((c) => c.codigoCargo)
  const actividades = codigos.length
    ? await prisma.dimActividadHechos.findMany({
        // El cargo base de una jefatura no tiene actividad propia: su ocupante es el de la jefatura (codigo_cargo_base).
        where:   { OR: [{ codigoCargo: { in: codigos } }, { codigoCargoBase: { in: codigos } }] },
        orderBy: [{ fechaHasta: { sort: 'desc', nulls: 'first' } }, { fechaDesde: 'desc' }],
        select:  { codigoCargo: true, codigoCargoBase: true, idSialRol: true, idSial: true, cuil: true, situacionRevista: true, fechaHasta: true },
      })
        .then((as) => {
          const propios = new Set(as.filter((a) => a.codigoCargo && codigos.includes(a.codigoCargo)).map((a) => a.codigoCargo))
          return as.map((a) => (a.codigoCargo && codigos.includes(a.codigoCargo) ? a
            : a.codigoCargoBase && !propios.has(a.codigoCargoBase) ? { ...a, codigoCargo: a.codigoCargoBase } : null))
            .filter((a): a is NonNullable<typeof a> => a !== null)
        })
    : []
  const cuils = [...new Set(actividades.map((a) => a.cuil).filter((c): c is string => !!c))]
  const personas = cuils.length
    ? await prisma.dimPersonas.findMany({ where: { cuil: { in: cuils } }, select: { cuil: true, apellidoNombre: true } })
    : []
  const nombrePorCuil = new Map(personas.map((p) => [p.cuil, p.apellidoNombre]))
  const ocupantePorCargo = new Map<string, { idSialRol: string; idSial: string | null; vigente: boolean; cuil: string | null; apellidoNombre: string | null; situacionRevista: string | null }>()
  for (const a of actividades) {
    if (!a.codigoCargo || ocupantePorCargo.has(a.codigoCargo)) continue
    ocupantePorCargo.set(a.codigoCargo, {
      idSialRol: a.idSialRol,
      idSial: a.idSial,
      vigente: a.fechaHasta === null,
      cuil: a.cuil,
      apellidoNombre: a.cuil ? nombrePorCuil.get(a.cuil) ?? null : null,
      situacionRevista: a.situacionRevista,
    })
  }

  // docRespBaja: expediente de baja del puesto del ocupante representante
  const idSialRoles = [...new Set([...ocupantePorCargo.values()].map((o) => o.idSialRol))]
  const puestosBaja = idSialRoles.length
    ? await prisma.dimPuestos.findMany({
        where:  { idSialRol: { in: idSialRoles } },
        select: { idSialRol: true, docRespBaja: true, codRep: true, descRep: true },
      })
    : []
  const docRespBajaPorRol = new Map(puestosBaja.map((p) => [p.idSialRol, p.docRespBaja]))
  // Repartición del cargo: la del puesto del ocupante (o del último ocupante) en el padrón.
  const reparticionPorRol = new Map(puestosBaja.map((p) => [p.idSialRol, p.descRep ? { codigo: p.codRep, nombre: p.descRep } : null]))

  // Reemplazo de cada cargo (retención): el cargo con cargo_retenido_codigo = este, o R-<código> / <código>-TTR,
  // con su ocupante actual si lo tiene.
  const reemplazos = codigos.length
    ? await prisma.$queryRaw<{ retenido: string; codigo: string; sub_estado: string | null; ocupante: string | null }[]>(Prisma.sql`
        SELECT DISTINCT ON (x.retenido) x.retenido, r.codigo_cargo AS codigo, r.sub_estado,
          (SELECT p.apellido_nombre FROM dim_actividad_hechos a LEFT JOIN dim_personas p ON p.cuil = a.cuil
            WHERE a.codigo_cargo = r.codigo_cargo AND a.fecha_hasta IS NULL LIMIT 1) AS ocupante
        FROM unnest(${codigos}::text[]) AS x(retenido)
        JOIN dim_cargos r ON r.cargo_retenido_codigo = x.retenido OR r.codigo_cargo IN ('R-' || x.retenido, x.retenido || '-TTR')
        WHERE r.estado IS DISTINCT FROM 'No vigente'
        ORDER BY x.retenido, (r.sub_estado = 'Ocupado') DESC, r.codigo_cargo`)
    : []
  const reemplazoPorCargo = new Map(reemplazos.map((r) => [r.retenido, { codigoCargo: r.codigo, subEstado: r.sub_estado, ocupante: r.ocupante }]))

  const rows = cargos.map((c) => {
    const ocupante = ocupantePorCargo.get(c.codigoCargo) ?? null
    return {
      codigoCargo:    c.codigoCargo,
      efector:        c.efector,
      codigoRegistro: c.codigoRegistro,
      carrera:        c.dimCarrera?.litCodReg ?? null,
      puesto:         c.dimTipoCargo?.nombre ?? c.literalPuestoLegacy ?? null,
      especialidad:   c.dimEspecialidad?.nombre ?? c.especialidadLegacy ?? null,
      modalidad:      c.modalidad,
      estado:         c.estado,
      subEstado:      c.subEstado,
      ocupante,
      docRespBaja:    ocupante ? (docRespBajaPorRol.get(ocupante.idSialRol) ?? null) : null,
      reparticion:    ocupante ? (reparticionPorRol.get(ocupante.idSialRol) ?? null) : null,
      reemplazo:      reemplazoPorCargo.get(c.codigoCargo) ?? null,
    }
  })
  if (!q.universo) return { rows, total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit) }
  // D2: el wizard arma la solicitud con ids de catálogo (hospital, escalafón, puesto); se resuelven
  // desde los datos del propio cargo dim (sigla del efector, código de registro y nombre del puesto).
  const [hospitales, crs] = await Promise.all([
    prisma.hospital.findMany({ where: { sigla: { in: [...new Set(rows.map((r) => r.efector).filter((e): e is string => !!e))] } }, select: { id: true, sigla: true } }),
    prisma.codigoRegistro.findMany({
      where: { codigo: { in: [...new Set(rows.map((r) => r.codigoRegistro).filter((c): c is string => !!c))] } },
      select: { codigo: true, escalafonId: true, escalafon: { select: { nombre: true } } },
    }),
  ])
  const puestos = crs.length
    ? await prisma.puestoCargo.findMany({
        where: { escalafonId: { in: crs.map((c) => c.escalafonId) } },
        select: { id: true, escalafonId: true, nombre: true, modalidad: true },
      })
    : []
  const hospitalPorSigla = new Map(hospitales.map((h) => [h.sigla.toUpperCase(), h.id]))
  const crPorCodigo = new Map(crs.map((c) => [c.codigo, c]))
  const norm = (t: string | null) => (t ?? '').trim().toLowerCase()
  const enriquecidas = rows.map((r) => {
    const cr = r.codigoRegistro ? crPorCodigo.get(r.codigoRegistro) : undefined
    const candidatos = cr ? puestos.filter((p) => p.escalafonId === cr.escalafonId && norm(p.nombre) === norm(r.puesto)) : []
    const puesto = (q.universo === 'pou' ? candidatos.find((p) => p.modalidad === 'pou') : undefined) ?? candidatos[0]
    return {
      ...r,
      hospitalId: r.efector ? hospitalPorSigla.get(r.efector.toUpperCase()) ?? null : null,
      escalafonId: cr?.escalafonId ?? null,
      escalafon: cr?.escalafon.nombre ?? null,
      puestoCargoId: puesto?.id ?? null,
    }
  })
  return { rows: enriquecidas, total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit) }
}
