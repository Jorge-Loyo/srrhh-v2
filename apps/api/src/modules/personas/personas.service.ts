import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import type { PersonasQuery, GrupoCatalogo } from './personas.schema.js'

// =============================================================================
// Personas sobre el esquema dim_* (sin tablas legacy).
//
//  - dim_personas            → la persona (PK = CUIL, que se usa como `id`).
//  - dim_actividad_hechos    → vínculo persona ↔ puesto (cuil, id_sial_rol,
//                              fecha_desde/hasta, codigo_cargo).
//  - dim_puestos             → puesto del import semanal (key id_sial_rol).
//  - dim_cargos              → cargo gestionado en el sistema (key codigo_cargo).
//
// CARGO ≠ PUESTO. `dim_actividad_hechos.codigo_cargo` a veces trae el código de
// CARRERA y no un cargo: solo cuenta como cargo si existe en dim_cargos (el
// LEFT JOIN a dim_cargos lo resuelve; si no matchea, "sin código de cargo").
//
// "Puesto principal" de una persona (ver NOTES.md): entre sus filas de
// actividad unidas a dim_puestos, la primera según
//   (fecha_hasta IS NULL) DESC, (puesto_hasta IS NULL) DESC,
//   fecha_desde DESC NULLS LAST, id DESC
// → el vigente primero; si no hay vigente, el último.
// =============================================================================

const CUIL_REGEX = /^\d{11}$/

// Fecha de alta: desde cuándo existe el puesto (con respaldo en la actividad).
const FECHA_ALTA = Prisma.sql`COALESCE(pu.puesto_desde, a.fecha_desde)`
// Fecha de modificación: último movimiento conocido del puesto.
const FECHA_MODIF = Prisma.sql`COALESCE(GREATEST(pu.padron_exist, pu.bajas_exist), pu.puesto_hasta, pu.puesto_desde, a.fecha_desde)`
// Orden "principal": vigente primero, si no hay vigente el último.
const ORDEN_PRINCIPAL = Prisma.sql`(a.fecha_hasta IS NULL) DESC, (pu.puesto_hasta IS NULL) DESC, a.fecha_desde DESC NULLS LAST, a.id DESC`
// Escalafón de una carrera: nombre del escalafón (o su literal si viene vacío).
const ESCALAFON_CARRERA = Prisma.sql`COALESCE(dc.escalafon, dc.lit_cod_reg)`

async function assertCuil(id: string): Promise<void> {
  if (!CUIL_REGEX.test(id)) throw AppError.notFound('Persona no encontrada')
  const rows = await prisma.$queryRaw<{ cuil: string }[]>(
    Prisma.sql`SELECT cuil FROM dim_personas WHERE cuil = ${id}`,
  )
  if (rows.length === 0) throw AppError.notFound('Persona no encontrada')
}

// S21: compila un grupo de la cascada de catálogo a UN EXISTS sobre la actividad
// de la persona. La persona matchea si tiene AL MENOS UNA fila de actividad
// (puesto + cargo) que cumple TODAS las dimensiones del grupo en esa misma
// fila — no solo su puesto "principal". Antes se filtraba sobre un LATERAL del
// cargo principal (plan patológico sobre ~50k personas); el EXISTS usa los
// índices de dim_actividad_hechos (cuil) y dim_puestos (pkey).
//   repartición         → dim_puestos.efector (sigla)
//   escalafón           → dim_puestos.codigo_registro ∈ dim_carreras del escalafón
//   código de registro  → dim_puestos.codigo_registro
//   modalidad           → dim_cargos.modalidad ('POF'/'POU')
//   puesto              → dim_cargos.tipo_cargo_id (dim_tipos_cargos.id)
//   especialidad        → dim_cargos.especialidad_id (dim_especialidades.id)
function condicionesCatalogo(g: GrupoCatalogo): Prisma.Sql | null {
  const conds: Prisma.Sql[] = []
  if (g.hospitalId) conds.push(Prisma.sql`pu2.efector = ${g.hospitalId}`)
  if (g.escalafonId)
    conds.push(Prisma.sql`pu2.codigo_registro IN (
      SELECT dc.codigo_registro FROM dim_carreras dc WHERE ${ESCALAFON_CARRERA} = ${g.escalafonId}
    )`)
  if (g.codigoRegistroId) conds.push(Prisma.sql`pu2.codigo_registro = ${g.codigoRegistroId}`)
  if (g.modalidad && g.modalidad !== 'ambos')
    conds.push(Prisma.sql`cc.modalidad = ${g.modalidad.toUpperCase()}`)
  if (g.puestoCargoId) {
    const n = Number(g.puestoCargoId)
    conds.push(Number.isInteger(n) ? Prisma.sql`cc.tipo_cargo_id = ${n}` : Prisma.sql`FALSE`)
  }
  if (g.especialidadPuestoId) {
    const n = Number(g.especialidadPuestoId)
    conds.push(Number.isInteger(n) ? Prisma.sql`cc.especialidad_id = ${n}` : Prisma.sql`FALSE`)
  }
  if (conds.length === 0) return null
  return Prisma.sql`EXISTS (
    SELECT 1 FROM dim_actividad_hechos a2
    JOIN dim_puestos pu2 ON pu2.id_sial_rol = a2.id_sial_rol
    LEFT JOIN dim_cargos cc ON cc.codigo_cargo = a2.codigo_cargo
    WHERE a2.cuil = p.cuil
      AND ${Prisma.join(conds, ' AND ')}
  )`
}

// LATERAL del puesto principal de una persona de la página. `extra` acota el
// puesto (ej. solo códigos de registro CPH). Siempre LIMIT 1 sobre la actividad
// indexada por cuil — se aplica solo a las ≤200 filas de la página.
function lateralPuesto(alias: string, extra: Prisma.Sql = Prisma.empty): Prisma.Sql {
  return Prisma.sql`
    LEFT JOIN LATERAL (
      SELECT
        pu.literal_puesto,
        pu.id_sial_rol,
        COALESCE(NULLIF(TRIM(pu.especialidad), ''), esp.nombre) AS especialidad,
        pu.efector,
        pu.codigo_registro,
        c.codigo_cargo,
        COALESCE(a.situacion_revista, pu.situacion_revista) AS situacion_revista,
        (a.fecha_hasta IS NULL) AS vigente,
        ${FECHA_ALTA} AS alta,
        ${FECHA_MODIF} AS modif
      FROM dim_actividad_hechos a
      JOIN dim_puestos pu ON pu.id_sial_rol = a.id_sial_rol
      LEFT JOIN dim_cargos c ON c.codigo_cargo = a.codigo_cargo
      LEFT JOIN dim_especialidades esp ON esp.id = c.especialidad_id
      WHERE a.cuil = pg.cuil ${extra}
      ORDER BY ${ORDEN_PRINCIPAL}
      LIMIT 1
    ) ${Prisma.raw(alias)} ON true`
}

interface PersonaRow {
  id: string
  cuil: string
  numeroDoc: string | null
  tipoDoc: string | null
  apellidoNombre: string
  fechaNacimiento: Date | null
  sexo: string | null
  especialidadPrincipal: string | null
  especialidadCph: string | null
  activo: boolean
  createdAt: Date | null
  updatedAt: Date | null
  puesto: string | null
  idSial: string | null
  efector: string | null
  codigoRegistro: string | null
  codigoCargo: string | null
  situacionRevista: string | null
  puestoVigente: boolean | null
}

export async function listPersonasService(query: PersonasQuery) {
  const {
    page,
    limit,
    search,
    activo,
    hospitalId,
    escalafonId,
    codigoRegistroId,
    modalidad,
    puestoCargoId,
    especialidadPuestoId,
    idSial,
    soloJefes,
    conCargoVigente,
  } = query
  const offset = (page - 1) * limit

  const conditions: Prisma.Sql[] = []

  if (search) {
    const like = `%${search}%`
    const tsQuery = search
      .trim()
      .split(/\s+/)
      .map((t) => `${t}:*`)
      .join(' & ')
    // DNI = los 8 dígitos centrales del CUIL (dim_personas no guarda documento).
    conditions.push(Prisma.sql`(
      to_tsvector('spanish_unaccent', p.apellido_nombre) @@ to_tsquery('spanish_unaccent', ${tsQuery})
      OR p.cuil ILIKE ${like}
      OR substring(p.cuil from 3 for 8) ILIKE ${like}
    )`)
  }

  if (activo !== undefined) conditions.push(Prisma.sql`p.activo = ${activo}`)

  // Cascada de catálogo: un EXISTS sobre la actividad de la persona (AND con el resto de los filtros).
  const catalogo = condicionesCatalogo({ hospitalId, escalafonId, codigoRegistroId, modalidad, puestoCargoId, especialidadPuestoId })
  if (catalogo) conditions.push(catalogo)

  // ID SIAL: el id_sial_rol exacto o el id_sial base (`<id>-<n>`).
  if (idSial) {
    const exacto = idSial.trim()
    const base = exacto.replace(/[\\%_]/g, '\\$&') + '-%'
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1 FROM dim_actividad_hechos a3
      WHERE a3.cuil = p.cuil
        AND (a3.id_sial_rol = ${exacto} OR a3.id_sial_rol LIKE ${base})
    )`)
  }

  // Solo jefes: actividad VIGENTE (sin fecha_hasta) sobre un cargo de CONDUCCIÓN.
  if (soloJefes)
    // Jefe: actividad abierta sobre un cargo de conducción o cuyo puesto trae JCAT (jefaturas ENF/TEC/SGAII).
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1 FROM dim_actividad_hechos aj
      LEFT JOIN dim_puestos pj ON pj.id_sial_rol = aj.id_sial_rol
      LEFT JOIN dim_cargos cj ON cj.codigo_cargo = aj.codigo_cargo
      LEFT JOIN dim_tipos_cargos tj ON tj.id = cj.tipo_cargo_id
      WHERE aj.cuil = p.cuil
        AND aj.fecha_hasta IS NULL
        AND (tj.tipo_cargo = 'conduccion' OR NULLIF(NULLIF(trim(pj.jcat), ''), '0') IS NOT NULL)
    )`)

  // Cargo vigente ocupado: actividad abierta sobre un cargo 'Vigente' de una
  // persona activa (mismo criterio que el alta de jurado CEETPS).
  if (conCargoVigente)
    conditions.push(Prisma.sql`p.activo = true AND EXISTS (
      SELECT 1 FROM dim_actividad_hechos av
      JOIN dim_cargos cv ON cv.codigo_cargo = av.codigo_cargo
      WHERE av.cuil = p.cuil
        AND av.fecha_hasta IS NULL
        AND cv.estado = 'Vigente'
    )`)

  const where = conditions.length
    ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
    : Prisma.empty

  // CTE `page`: se pagina primero sobre dim_personas y recién después se
  // resuelve el puesto principal (LATERAL) solo para las filas de la página.
  const [rows, totalRows] = await Promise.all([
    prisma.$queryRaw<PersonaRow[]>(Prisma.sql`
      WITH page AS (
        SELECT p.cuil, p.apellido_nombre, p.fecha_nacimiento, p.sexo, p.activo,
          p.especialidad, p.salud_1er_cargo
        FROM dim_personas p
        ${where}
        ORDER BY p.apellido_nombre ASC, p.cuil ASC
        LIMIT ${limit} OFFSET ${offset}
      )
      SELECT
        pg.cuil AS id, pg.cuil,
        substring(pg.cuil from 3 for 8) AS "numeroDoc",
        'DNI' AS "tipoDoc",
        COALESCE(pg.apellido_nombre, '') AS "apellidoNombre",
        pg.fecha_nacimiento AS "fechaNacimiento",
        pg.sexo,
        COALESCE(NULLIF(TRIM(pg.especialidad), ''), pr.especialidad) AS "especialidadPrincipal",
        cph.especialidad AS "especialidadCph",
        pg.activo,
        COALESCE(pg.salud_1er_cargo, pr.alta) AS "createdAt",
        pr.modif AS "updatedAt",
        pr.literal_puesto AS "puesto",
        REGEXP_REPLACE(pr.id_sial_rol, '-[^-]+$', '') AS "idSial",
        pr.efector,
        pr.codigo_registro AS "codigoRegistro",
        pr.codigo_cargo AS "codigoCargo",
        pr.situacion_revista AS "situacionRevista",
        pr.vigente AS "puestoVigente"
      FROM page pg
      ${lateralPuesto('pr')}
      ${lateralPuesto('cph', Prisma.sql`AND pu.codigo_registro IN ('22', '37')`)}
      ORDER BY pg.apellido_nombre ASC, pg.cuil ASC
    `),
    prisma.$queryRaw<{ count: bigint }[]>(Prisma.sql`
      SELECT count(*)::bigint AS count FROM dim_personas p ${where}
    `),
  ])

  const total = Number(totalRows[0]?.count ?? 0)
  return { data: rows, meta: { total, page, limit, pages: Math.ceil(total / limit) } }
}

interface ActividadRow {
  actividadId: number
  idSialRol: string
  situacionRevista: string | null
  fechaDesde: Date | null
  fechaHasta: Date | null
  puestoSituacionRevista: string | null
  literalPuesto: string | null
  especialidad: string | null
  codigoRegistro: string | null
  litCodReg: string | null
  escalafon: string | null
  codRep: string | null
  descRep: string | null
  bloqDesde: Date | null
  blMotivo: string | null
  srDocRespald: string | null
  efector: string | null
  efectorNombre: string | null
  // null cuando el codigo_cargo de la actividad NO existe en dim_cargos.
  codigoCargo: string | null
  cargoIdSistema: string | null
  tipoCargo: string | null
  tipoCargoNombre: string | null
  tienePuesto: boolean
  jcat: string | null
  codigoBase: string | null
  baseLiteralPuesto: string | null
  baseEspecialidad: string | null
  alta: Date | null
  modif: Date | null
}

interface ConcursoRow {
  id: string
  estado: string
  subEstado: string | null
  resolucionDesignacion: string | null
  fechaResolucion: Date | null
  cargoSial: string | null
  createdAt: Date
  concursoId: string
  etapa: number | null
  fechaVacante: Date | null
  efector: string
  efectorNombre: string | null
  codigoCargo: string | null
  literalPuesto: string | null
}

function mapConcurso(r: ConcursoRow) {
  return {
    id: r.id,
    estado: r.estado,
    subEstado: r.subEstado,
    resolucionDesignacion: r.resolucionDesignacion,
    fechaResolucion: r.fechaResolucion,
    cargoSial: r.cargoSial,
    createdAt: r.createdAt,
    cargo: { id: r.codigoCargo ?? '', codigo: r.codigoCargo, literalPuesto: r.literalPuesto },
    hospital: { id: r.efector, sigla: r.efector, nombre: r.efectorNombre ?? r.efector },
    concurso: { id: r.concursoId, etapa: r.etapa, fechaVacante: r.fechaVacante },
  }
}

export async function getPersonaByIdService(id: string) {
  if (!CUIL_REGEX.test(id)) throw AppError.notFound('Persona no encontrada')
  const personas = await prisma.$queryRaw<
    {
      cuil: string
      apellidoNombre: string | null
      fechaNacimiento: Date | null
      sexo: string | null
      activo: boolean
      telefono: string | null
      mailPersonal: string | null
      mailLaboral: string | null
      domicilio: string | null
      localidad: string | null
      provincia: string | null
      antiguedadDesde: Date | null
      especialidad: string | null
      salud1erCargo: Date | null
    }[]
  >(Prisma.sql`
    SELECT
      cuil,
      apellido_nombre AS "apellidoNombre",
      fecha_nacimiento AS "fechaNacimiento",
      sexo, activo, telefono,
      mail_personal AS "mailPersonal",
      mail_laboral AS "mailLaboral",
      domicilio, localidad, provincia,
      COALESCE(antiguedad_desde, salud_1er_cargo) AS "antiguedadDesde",
      NULLIF(TRIM(especialidad), '') AS especialidad,
      salud_1er_cargo AS "salud1erCargo"
    FROM dim_personas
    WHERE cuil = ${id}
  `)
  const persona = personas[0]
  if (!persona) throw AppError.notFound('Persona no encontrada')

  const [actividad, cph, ceetps] = await Promise.all([
    // Una fila por cada actividad de la persona (cada id_sial_rol y cada
    // período). El cargo solo se resuelve si el código existe en dim_cargos.
    prisma.$queryRaw<ActividadRow[]>(Prisma.sql`
      SELECT
        a.id AS "actividadId",
        a.id_sial_rol AS "idSialRol",
        a.situacion_revista AS "situacionRevista",
        a.fecha_desde AS "fechaDesde",
        a.fecha_hasta AS "fechaHasta",
        pu.situacion_revista AS "puestoSituacionRevista",
        pu.literal_puesto AS "literalPuesto",
        COALESCE(NULLIF(TRIM(pu.especialidad), ''), esp.nombre) AS "especialidad",
        pu.codigo_registro AS "codigoRegistro",
        dc.lit_cod_reg AS "litCodReg",
        ${ESCALAFON_CARRERA} AS "escalafon",
        pu.cod_rep AS "codRep",
        pu.desc_rep AS "descRep",
        pu.bloq_desde AS "bloqDesde",
        pu.bl_motivo AS "blMotivo",
        pu.sr_doc_respald AS "srDocRespald",
        pu.efector,
        ef.nombre AS "efectorNombre",
        c.codigo_cargo AS "codigoCargo",
        c.cargo_id_sistema::text AS "cargoIdSistema",
        t.tipo_cargo AS "tipoCargo",
        t.nombre AS "tipoCargoNombre",
        (pu.id_sial_rol IS NOT NULL) AS "tienePuesto",
        NULLIF(NULLIF(trim(pu.jcat), ''), '0') AS jcat,
        COALESCE(a.codigo_cargo_base, jb.codigo_base) AS "codigoBase",
        tb.nombre AS "baseLiteralPuesto",
        eb.nombre AS "baseEspecialidad",
        ${FECHA_ALTA} AS alta,
        ${FECHA_MODIF} AS modif
      FROM dim_actividad_hechos a
      LEFT JOIN dim_puestos pu ON pu.id_sial_rol = a.id_sial_rol
      LEFT JOIN dim_cargos c ON c.codigo_cargo = a.codigo_cargo
      LEFT JOIN dim_ceetps_jefatura_base jb ON jb.codigo_jefatura = a.codigo_cargo AND a.fecha_hasta IS NULL
      LEFT JOIN dim_cargos cb ON cb.codigo_cargo = COALESCE(a.codigo_cargo_base, jb.codigo_base)
      LEFT JOIN dim_tipos_cargos tb ON tb.id = cb.tipo_cargo_id
      LEFT JOIN dim_especialidades eb ON eb.id = cb.especialidad_id
      LEFT JOIN dim_especialidades esp ON esp.id = c.especialidad_id
      LEFT JOIN dim_tipos_cargos t ON t.id = c.tipo_cargo_id
      LEFT JOIN dim_carreras dc ON dc.codigo_registro = pu.codigo_registro
      LEFT JOIN dim_efectores ef ON ef.sigla = pu.efector
      WHERE a.cuil = ${id}
      ORDER BY (pu.id_sial_rol IS NOT NULL) DESC, ${ORDEN_PRINCIPAL}
    `),
    prisma.$queryRaw<ConcursoRow[]>(Prisma.sql`
      SELECT
        cph.id::text AS id,
        co.estado::text AS estado,
        cph.sub_estado AS "subEstado",
        cph.resolucion_designacion AS "resolucionDesignacion",
        cph.fecha_resolucion AS "fechaResolucion",
        cph.cargo_sial AS "cargoSial",
        cph.created_at AS "createdAt",
        co.id::text AS "concursoId",
        co.etapa::int AS etapa,
        COALESCE(cph.fecha_baja, co.fecha_inicio) AS "fechaVacante",
        co.efector,
        ef.nombre AS "efectorNombre",
        co.codigo_cargo AS "codigoCargo",
        COALESCE(cph.puesto_solicitado, t.nombre) AS "literalPuesto"
      FROM dim_concurso_cph cph
      JOIN dim_concurso co ON co.id = cph.concurso_id
      LEFT JOIN dim_efectores ef ON ef.sigla = co.efector
      LEFT JOIN dim_tipos_cargos t ON t.id = co.tipo_cargo_id
      WHERE cph.designado_ref_cuil = ${id}
      ORDER BY cph.created_at DESC
    `),
    prisma.$queryRaw<ConcursoRow[]>(Prisma.sql`
      SELECT
        ce.id::text AS id,
        co.estado::text AS estado,
        ce.sub_estado AS "subEstado",
        ce.resolucion_designacion AS "resolucionDesignacion",
        NULL::date AS "fechaResolucion",
        ce.codigo_sial AS "cargoSial",
        ce.created_at AS "createdAt",
        co.id::text AS "concursoId",
        co.etapa::int AS etapa,
        COALESCE(ce.fecha_baja, co.fecha_inicio) AS "fechaVacante",
        co.efector,
        ef.nombre AS "efectorNombre",
        co.codigo_cargo AS "codigoCargo",
        COALESCE(ce.puesto_designado, ce.puesto_solicitado, t.nombre) AS "literalPuesto"
      FROM dim_concurso_ceetps ce
      JOIN dim_concurso co ON co.id = ce.concurso_id
      LEFT JOIN dim_efectores ef ON ef.sigla = co.efector
      LEFT JOIN dim_tipos_cargos t ON t.id = co.tipo_cargo_id
      WHERE ce.designado_ref_cuil = ${id}
      ORDER BY ce.created_at DESC
    `),
  ])

  // Ocupaciones (forma que ya consume el panel): una por fila de actividad.
  // Jefe = el puesto trae JCAT o el cargo es de conducción. Si la jefatura tiene un cargo base adentro, la persona
  // muestra los dos cargos: la jefatura y, a continuación, su base.
  const ocupaciones = actividad.flatMap((r) => {
    const esJefatura = !!r.jcat || r.tipoCargo === 'conduccion'
    const situacion = r.situacionRevista ?? r.puestoSituacionRevista
    const o = {
      id: String(r.actividadId),
      personaId: id,
      cargoId: r.cargoIdSistema ?? r.codigoCargo ?? '',
      idSialRol: r.idSialRol,
      cuilYRol: null,
      situacionRevista: situacion,
      desde: r.fechaDesde,
      hasta: r.fechaHasta,
      codigoJefaturas: esJefatura ? (r.jcat ?? 'conduccion') : null,
      jefeEscalafon: esJefatura ? (r.jcat ? `JCAT ${r.jcat}` : r.tipoCargoNombre) : null,
      jcat: r.jcat,
      cargoBaseDe: null as string | null,
      documentacionJefatura: null,
      comentariosJefaturas: null,
      comision: null,
      repaComision: null,
      codSituacion: null,
      // Documento que respalda la situación de revista (retención, comisión).
      documentacionDelRol: r.srDocRespald,
      documentacionBaja: null,
      cargoDesdeFecha: r.fechaDesde,
      cargoHastaFecha: r.fechaHasta,
      fechaBloqueo: r.bloqDesde,
      bloqueoComentario: null,
      bloqMotivo: r.blMotivo,
      snapshotId: null,
      cargo: {
        id: r.cargoIdSistema ?? r.codigoCargo ?? '',
        // null cuando el código de la actividad no es un cargo de dim_cargos.
        codigo: r.codigoCargo,
        codigoRepa: r.codRep,
        descripcionRepa: r.descRep,
        literalPuesto: r.literalPuesto,
        especialidadPuesto: null,
        especialidadLegacy: null,
        especialidad: r.especialidad,
        hospital: r.efector
          ? { id: r.efector, sigla: r.efector, nombre: r.efectorNombre ?? r.efector }
          : null,
        codigoRegistro: r.codigoRegistro
          ? { id: r.codigoRegistro, codigo: r.codigoRegistro, literal: r.litCodReg ?? '' }
          : null,
      },
    }
    if (!r.codigoBase) return [o]
    const base = {
      ...o,
      id: `${r.actividadId}-base`,
      cargoId: r.codigoBase,
      codigoJefaturas: null,
      jefeEscalafon: null,
      jcat: null,
      cargoBaseDe: r.codigoCargo,
      cargo: {
        ...o.cargo,
        id: r.codigoBase,
        codigo: r.codigoBase,
        literalPuesto: r.baseLiteralPuesto ?? r.literalPuesto,
        especialidad: r.baseEspecialidad ?? r.especialidad,
      },
    }
    return [o, base]
  })

  // Historial de padrón: cada id_sial_rol que tuvo la persona, con sus fechas.
  const padronHistorico = [...actividad]
    .sort((x, y) => (y.fechaDesde?.getTime() ?? 0) - (x.fechaDesde?.getTime() ?? 0))
    .map((r) => ({
      id: String(r.actividadId),
      fechaAsignada: r.fechaDesde,
      idSialRol: r.idSialRol,
      escalafon: r.escalafon,
      hospitalSigla: r.efector,
      literalPuesto: r.literalPuesto,
      especialidad: r.especialidad,
      agrupador: null,
      situacionRevista: r.situacionRevista ?? r.puestoSituacionRevista,
      estadoPersona: r.fechaHasta ? 'Baja' : 'Vigente',
      snapshot: { id: String(r.actividadId), fechaAsignada: r.fechaDesde, filename: '' },
    }))

  // Puesto principal = primera fila con puesto (ya viene ordenada).
  const principal = actividad.find((r) => r.tienePuesto)

  return {
    id: persona.cuil,
    cuil: persona.cuil,
    numeroDoc: persona.cuil.slice(2, 10),
    tipoDoc: 'DNI',
    apellidoNombre: persona.apellidoNombre ?? '',
    fechaNacimiento: persona.fechaNacimiento,
    sexo: persona.sexo,
    especialidadPrincipal: persona.especialidad ?? principal?.especialidad ?? null,
    activo: persona.activo,
    createdAt: persona.salud1erCargo ?? principal?.alta ?? null,
    updatedAt: principal?.modif ?? null,
    telefono: persona.telefono,
    mailPersonal: persona.mailPersonal,
    mailLaboral: persona.mailLaboral,
    domicilio: persona.domicilio,
    localidad: persona.localidad,
    provincia: persona.provincia,
    antiguedadDesde: persona.antiguedadDesde,
    ocupaciones,
    padronHistorico,
    concursosCphDesignado: cph.map(mapConcurso),
    concursosCeetpsDesignado: ceetps.map(mapConcurso),
  }
}

export async function getPersonaSialRolesService(id: string) {
  await assertCuil(id)
  return prisma.$queryRaw<
    {
      idSialRol: string
      cargoId: string | null
      codigoCargo: string | null
      codigoRegistro: string | null
      literalPuesto: string | null
      especialidadNombre: string | null
      hospitalSigla: string | null
      desde: Date | null
      hasta: Date | null
      situacionRevista: string | null
    }[]
  >(Prisma.sql`
    SELECT
      a.id_sial_rol        AS "idSialRol",
      COALESCE(c.cargo_id_sistema::text, c.codigo_cargo) AS "cargoId",
      c.codigo_cargo       AS "codigoCargo",
      pu.codigo_registro   AS "codigoRegistro",
      pu.literal_puesto    AS "literalPuesto",
      COALESCE(NULLIF(TRIM(pu.especialidad), ''), esp.nombre) AS "especialidadNombre",
      pu.efector           AS "hospitalSigla",
      a.fecha_desde        AS desde,
      a.fecha_hasta        AS hasta,
      COALESCE(a.situacion_revista, pu.situacion_revista) AS "situacionRevista"
    FROM dim_actividad_hechos a
    LEFT JOIN dim_puestos pu ON pu.id_sial_rol = a.id_sial_rol
    LEFT JOIN dim_cargos c ON c.codigo_cargo = a.codigo_cargo
    LEFT JOIN dim_especialidades esp ON esp.id = c.especialidad_id
    WHERE a.cuil = ${id}
    ORDER BY (a.fecha_hasta IS NULL) DESC, a.fecha_desde DESC NULLS LAST, a.id DESC
  `)
}

// Bajas SIAL de la persona: puestos suyos que figuran en las bajas semanales (bajas_exist), con el motivo y el
// documento de baja. Un puesto_hasta que viene solo del padrón es el fin del mandato o del período (jefaturas,
// conducción), no una baja: no se muestra como baja (Jorge, 11/12/2026).
export async function getPersonaBajasSialService(id: string) {
  await assertCuil(id)
  return prisma.$queryRaw<
    {
      cargo: string
      lit_puesto: string | null
      escalafon: string | null
      cargo_desde: Date | null
      cargo_hasta: Date | null
      mot_baja: string | null
      doc_resp_baja: string | null
      desc_rep: string | null
      car_codigo: string | null
      codigo_cargo: string | null
    }[]
  >(Prisma.sql`
    SELECT
      pu.id_sial_rol AS cargo,
      pu.literal_puesto AS lit_puesto,
      dc.escalafon AS escalafon,
      COALESCE(
        pu.puesto_desde,
        (SELECT min(a.fecha_desde) FROM dim_actividad_hechos a
          WHERE a.cuil = ${id} AND a.id_sial_rol = pu.id_sial_rol)
      ) AS cargo_desde,
      pu.puesto_hasta AS cargo_hasta,
      pu.motivo_baja AS mot_baja,
      pu.doc_resp_baja,
      pu.desc_rep,
      pu.codigo_registro AS car_codigo,
      (SELECT c.codigo_cargo
         FROM dim_actividad_hechos a
         JOIN dim_cargos c ON c.codigo_cargo = a.codigo_cargo
        WHERE a.cuil = ${id} AND a.id_sial_rol = pu.id_sial_rol
        ORDER BY a.fecha_desde DESC NULLS LAST, a.id DESC
        LIMIT 1) AS codigo_cargo
    FROM dim_puestos pu
    LEFT JOIN dim_carreras dc ON dc.codigo_registro = pu.codigo_registro
    WHERE pu.puesto_hasta IS NOT NULL
      AND pu.bajas_exist IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM dim_actividad_hechos a
        WHERE a.cuil = ${id} AND a.id_sial_rol = pu.id_sial_rol
      )
    ORDER BY pu.id_sial_rol
  `)
}

// Catálogos de los filtros de Personas (efectores, carreras, tipos de cargo y
// especialidades de dim_*), en las mismas formas que consume FiltrosCatalogo.
// Ids dim: efector = sigla, escalafón = nombre del escalafón, código de
// registro = dim_carreras.codigo_registro, puesto = dim_tipos_cargos.id,
// especialidad = dim_especialidades.id.
export async function getPersonasCatalogosService() {
  const [efectores, carreras, tipos, especialidades] = await Promise.all([
    prisma.$queryRaw<{ sigla: string; nombre: string | null }[]>(Prisma.sql`
      SELECT sigla, nombre FROM dim_efectores WHERE activo = true ORDER BY sigla
    `),
    prisma.$queryRaw<{ codigo: string; literal: string; escalafon: string }[]>(Prisma.sql`
      SELECT dc.codigo_registro AS codigo, dc.lit_cod_reg AS literal, ${ESCALAFON_CARRERA} AS escalafon
      FROM dim_carreras dc WHERE dc.activo = true ORDER BY dc.codigo_registro
    `),
    prisma.$queryRaw<{ id: number; nombre: string; codigoRegistro: string; escalafon: string }[]>(Prisma.sql`
      SELECT t.id, t.nombre, t.codigo_registro AS "codigoRegistro", ${ESCALAFON_CARRERA} AS escalafon
      FROM dim_tipos_cargos t
      JOIN dim_carreras dc ON dc.codigo_registro = t.codigo_registro
      WHERE t.activo = true
      ORDER BY t.nombre
    `),
    prisma.$queryRaw<{ id: number; tipoCargoId: number; nombre: string }[]>(Prisma.sql`
      SELECT id, tipo_cargo_id AS "tipoCargoId", nombre
      FROM dim_especialidades WHERE activo = true ORDER BY nombre
    `),
  ])

  const espPorTipo = new Map<number, { id: string; nombre: string }[]>()
  for (const e of especialidades) {
    const arr = espPorTipo.get(e.tipoCargoId) ?? []
    arr.push({ id: String(e.id), nombre: e.nombre })
    espPorTipo.set(e.tipoCargoId, arr)
  }

  // Un escalafón por nombre (varios códigos de registro pueden compartirlo).
  const porEscalafon = new Map<string, { codigos: string[] }>()
  for (const c of carreras) {
    const entry = porEscalafon.get(c.escalafon) ?? { codigos: [] }
    entry.codigos.push(c.codigo)
    porEscalafon.set(c.escalafon, entry)
  }

  return {
    hospitales: efectores.map((e) => ({ id: e.sigla, sigla: e.sigla, nombre: e.nombre ?? e.sigla })),
    escalafones: [...porEscalafon.entries()].map(([nombre, { codigos }]) => ({
      id: nombre,
      codigo: codigos[0] ?? '',
      nombre,
      activo: true,
      codigosRegistro: codigos.map((codigo) => ({ codigo })),
    })),
    codigosRegistro: carreras.map((c) => ({
      id: c.codigo,
      codigo: c.codigo,
      literal: c.literal,
      escalafonId: c.escalafon,
    })),
    puestos: tipos.map((t) => ({
      id: String(t.id),
      nombre: t.nombre,
      escalafonId: t.escalafon,
      codigoRegistro: t.codigoRegistro,
      especialidades: espPorTipo.get(t.id) ?? [],
    })),
  }
}
