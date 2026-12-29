import { createRequire } from 'node:module'
import type { Prisma } from '@prisma/client'
import { normalizarTexto } from '@srrhh/normalizacion'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'

// xlsx es CJS — mismo patrón que organigrama.service.ts / bajas-sial.service.ts
// (createRequire porque este proyecto es ESM).
const require = createRequire(import.meta.url)
const XLSX = require('xlsx') as {
  read: (
    data: Buffer,
    opts: Record<string, unknown>,
  ) => { SheetNames: string[]; Sheets: Record<string, unknown> }
  utils: { sheet_to_json: (ws: unknown, opts: Record<string, unknown>) => unknown[][] }
}

// ─────────────────────────────────────────────────────────────────────────────
// Migración legacy (dotacion-rrhh -> v2), puerto simplificado de
// controllers/pouController.js + services/PouService.js + modules/carga-masiva/pou/*.
// Simplificación deliberada respecto a la app vieja (decisión de Agustín): sin
// período/histórico — no hay preview/diff/confirm, cada Excel subido
// reemplaza la tabla `pou` entera, igual que el módulo Árbol del organigrama.
// ─────────────────────────────────────────────────────────────────────────────

export interface PouRow {
  id: string
  sigla: string
  descripcionSigla: string | null
  perfil: string
  especialidad: string
  dotacionDiaria: number | null
  dotacionSem: number | null
  dotacionTotal: number | null
  activos: number | null
  tecnicos: number | null
  vacantes: number | null
}

export interface TriangulacionRow {
  sigla: string
  codigo: string
  estadoCargo: string
  subEstado: string | null
  especialidadLegacy: string | null
  fechaVacante: Date | null
  tieneConcurso: boolean
  tipoConcurso: string | null
  pouPerfil: string | null
  pouEspecialidad: string | null
  dotacionTotal: number | null
  pouActivos: number | null
  pouVacantes: number | null
  estadoPou: 'CON POU' | 'SIN POU' | 'SUPLENTE' | 'SIN CLASIFICAR'
}

// ── Comparación POU vs sistema ──────────────────────────────────────────────
// Devuelve filas agrupadas por sigla+perfil+especialidad con conteos del
// documento POU y conteos reales de cargos CPH-G* en el sistema.
// Solo incluye cargos POU: CPH-G, CPH-G-NM, CPH-G-J (guardia + jefes guardia).

export interface ComparacionPouRow {
  sigla: string
  perfil: string
  especialidad: string
  // Norma vigente (resolución, dim_pou_norma_*): cargos = diaria × 7 + semanal
  pouDotacion: number
  // Norma semanal (dim_pou_ocupacion, lo que Hacienda declara y paga): informativa
  pouActivos: number
  pouVacantes: number
  semanalDotacion: number | null
  semanalDiaria: number | null
  semanalSemanal: number | null
  // Sistema (cargos CPH-G* vigentes + validacion_vacante)
  sistemaTotal: number
  sistemaOcupado: number
  /** Ocupados por alguien en retención de cargo (padrón): no cubren la guardia. */
  sistemaRetenido: number
  sistemaVacante: number
  sistemaConcurso: number
  sistemaValidacion: number
  // Diferencia: pouDotacion - sistemaTotal (negativo = más cargos que la norma)
  diferencia: number
  // true = fila de la norma vigente; false = cargos en sistema sin fila en la norma
  enNorma: boolean
  // Norma vigente: dotación diaria y semanal
  pouDiaria: number | null
  pouSemanal: number | null
  // Cargos ocupados por día del POU del ocupante (padrón), de lunes a domingo, y ocupados sin día cargado
  ocupadosPorDia: number[]
  ocupadosSinDia: number
}

// Criterio POU Guardia: cargos CPH-G identificados por literal_puesto.
// Reemplaza el viejo unificador_puesto = 'POU Guardia' (columna dropeada).
const COND_POU_GUARDIA = `(
  UPPER(c.literal_puesto) LIKE '%GUARDIA%'
  OR UPPER(c.literal_puesto) LIKE '%GUARDIA MEDICO%'
)`
const CASE_PERFIL = `
  CASE UPPER(c.literal_puesto)
    WHEN 'ESPECIALISTA EN LA GUARDIA MEDICO' THEN 'especialista en la guardia medico'
    WHEN 'PROFESIONAL GUARDIA MEDICO'        THEN 'profesional de la guardia medico'
    WHEN 'KINESIOLOGO DE GUARDIA'            THEN 'profesional de la salud'
    WHEN 'BIOQUIMICO DE GUARDIA'             THEN 'profesional de la salud'
    WHEN 'FARMACEUTICO DE GUARDIA'           THEN 'profesional de la salud'
    WHEN 'OBSTETRICA DE GUARDIA'             THEN 'profesional de la salud'
    WHEN 'PSICOLOGO DE GUARDIA'              THEN 'profesional de la salud'
    WHEN 'ASISTENTE SOCIAL DE GUARDIA'       THEN 'profesional de la salud'
    WHEN 'TRABAJADOR SOCIAL DE GUARDIA'      THEN 'profesional de la salud'
    WHEN 'ODONTOLOGO DE GUARDIA'             THEN 'profesional de la salud'
    WHEN 'BACTERIOLOGO DE GUARDIA'           THEN 'profesional de la salud'
    WHEN 'FONOAUDIOLOGO DE GUARDIA'          THEN 'profesional de la salud'
    WHEN 'TERAPISTA OCUPACIONAL DE GUARDIA'  THEN 'profesional de la salud'
    ELSE CASE
      WHEN UPPER(c.literal_puesto) LIKE 'JEFE%UNIDAD%'  THEN 'jefe de unidad'
      WHEN UPPER(c.literal_puesto) LIKE 'JEFE%SECCION%' THEN 'jefe de seccion'
      ELSE NULL
    END
  END
`

const CASE_ESPECIALIDAD = `
  CASE UPPER(c.literal_puesto)
    WHEN 'ESPECIALISTA EN LA GUARDIA MEDICO' THEN unaccent(lower(COALESCE(c.especialidad_legacy,'')))
    WHEN 'PROFESIONAL GUARDIA MEDICO'        THEN 'sin especialidad'
    WHEN 'KINESIOLOGO DE GUARDIA'            THEN 'kinesiologo/a'
    WHEN 'BIOQUIMICO DE GUARDIA'             THEN 'bioquimico/a'
    WHEN 'FARMACEUTICO DE GUARDIA'           THEN 'farmaceutico/a'
    WHEN 'OBSTETRICA DE GUARDIA'             THEN 'obstetrica'
    WHEN 'PSICOLOGO DE GUARDIA'              THEN 'psicologo/a'
    WHEN 'ASISTENTE SOCIAL DE GUARDIA'       THEN 'trabajador/a social'
    WHEN 'TRABAJADOR SOCIAL DE GUARDIA'      THEN 'trabajador/a social'
    WHEN 'ODONTOLOGO DE GUARDIA'             THEN 'odontologo/a'
    WHEN 'BACTERIOLOGO DE GUARDIA'           THEN 'bacteriologo/a'
    WHEN 'FONOAUDIOLOGO DE GUARDIA'          THEN 'fonoaudiologia'
    WHEN 'TERAPISTA OCUPACIONAL DE GUARDIA'  THEN 'terapia ocupacional'
    ELSE CASE
      WHEN UPPER(c.literal_puesto) LIKE 'JEFE%UNIDAD%'  THEN 'jefe de unidad'
      WHEN UPPER(c.literal_puesto) LIKE 'JEFE%SECCION%' THEN 'jefe de seccion'
      ELSE NULL
    END
  END
`

export interface ComparacionDetalleCargo {
  codigo: string
  estado: string
  subEstado: string | null
  especialidadLegacy: string | null
  ocupanteNombre: string | null
  ocupanteCuil: string | null
  ocupanteIdSial: string | null
  /** Día del POU y escritorio del ocupante, según el padrón. */
  dia: string | null
  escritorio: string | null
  pouDesde: Date | null
  /** Situación de revista del ocupante en el padrón; si retiene, el puesto que ejerce. */
  situacionRevista: string | null
  retieneParaPuesto: string | null
  retieneParaRep: string | null
  retieneParaDia: string | null
}

// Cargos POU (CPH-G y jefaturas de guardia CPH-J-POU) en dim, con su fila de la norma (dim_cargos.pou_id, ver vincularCargosPou.ts).
// Estados normalizados a los valores que usa la UI: vigente | validacion_vacante; ocupado | vacante | concurso.
// Los cargos sin fila en la norma se agrupan por su perfil/especialidad derivados del tipo de cargo.
export const SQL_CARGOS_POU_DIM = `
  SELECT c.codigo_cargo AS codigo, c.efector AS sigla, c.pou_id,
         CASE c.estado WHEN 'En validación' THEN 'validacion_vacante' ELSE 'vigente' END AS estado,
         CASE
           -- Ocupado por alguien que retiene el cargo (ejerce otro puesto): no cubre la guardia.
           WHEN c.sub_estado = 'Ocupado' AND pu.situacion_revista ILIKE 'retenci%' THEN 'retenido'
           WHEN c.sub_estado = 'Ocupado' THEN 'ocupado'
           WHEN EXISTS (SELECT 1 FROM dim_concurso k WHERE k.codigo_cargo = c.codigo_cargo
                        AND k.estado IN ('no_iniciado','autorizado','activo')) THEN 'concurso'
           ELSE 'vacante'
         END AS sub_estado,
         COALESCE(p.perfil, CASE t.nombre
           WHEN 'especialista en la guardia medico' THEN 'especialista en la guardia medico'
           WHEN 'profesional guardia medico' THEN 'profesional de la guardia medico'
           ELSE CASE WHEN c.codigo_cargo LIKE 'CPH-J-POU-%' THEN COALESCE(t.nombre, 'jefatura') ELSE 'profesional de la salud' END END) AS perfil,
         COALESCE(p.especialidad, CASE t.nombre
           WHEN 'especialista en la guardia medico' THEN COALESCE(e.nombre, 'sin especialidad cargada')
           WHEN 'profesional guardia medico' THEN 'sin especialidad'
           ELSE COALESCE(e.nombre, t.nombre) END) AS especialidad,
         e.nombre AS especialidad_cargo,
         -- Día y escritorio del POU en que trabaja el ocupante, según el padrón.
         CASE upper(unaccent(pu.dia))
           WHEN 'LUNES' THEN 1 WHEN 'MARTES' THEN 2 WHEN 'MIERCOLES' THEN 3 WHEN 'JUEVES' THEN 4
           WHEN 'VIERNES' THEN 5 WHEN 'SABADO' THEN 6 WHEN 'DOMINGO' THEN 7
         END AS dia_num,
         pu.dia, pu.escritorio, pu.pou_desde, pu.situacion_revista, a.cuil, a.id_sial_rol
  FROM dim_cargos c
  LEFT JOIN dim_pou_ocupacion p ON p.id = c.pou_id
  LEFT JOIN dim_actividad_hechos a ON a.codigo_cargo = c.codigo_cargo AND a.fecha_hasta IS NULL
  LEFT JOIN dim_puestos pu ON pu.id_sial_rol = a.id_sial_rol
  LEFT JOIN dim_tipos_cargos t ON t.id = c.tipo_cargo_id
  LEFT JOIN dim_especialidades e ON e.id = c.especialidad_id
  WHERE (c.codigo_cargo LIKE 'CPH-G-%' OR c.codigo_cargo LIKE 'CPH-J-POU-%') AND c.estado <> 'No vigente'
    -- Solo efectores que declaran POU. Los que no (SAME: SSSAME y DGESAME; EAIT; atención primaria: DGATP y SSAPAC)
    -- tienen otro esquema y quedan aparte (Jorge, 15/12/2026).
    AND EXISTS (SELECT 1 FROM dim_pou_ocupacion pe WHERE pe.sigla = c.efector)`

export async function detalleCargosComparacionService(
  sigla: string,
  perfil: string,
  especialidad: string,
): Promise<ComparacionDetalleCargo[]> {
  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
    `
    SELECT g.codigo, g.estado, g.sub_estado, g.especialidad_cargo,
           pe.apellido_nombre AS ocupante_nombre, g.cuil AS ocupante_cuil, g.id_sial_rol AS ocupante_id_sial,
           g.dia, g.escritorio, g.pou_desde, g.situacion_revista,
           ot.literal_puesto AS retiene_para_puesto, ot.desc_rep AS retiene_para_rep, ot.dia AS retiene_para_dia
    FROM (${SQL_CARGOS_POU_DIM}) g
    LEFT JOIN dim_personas pe ON pe.cuil = g.cuil
    -- Si retiene el cargo de guardia: el otro puesto activo que ejerce la persona (padrón).
    LEFT JOIN LATERAL (
      SELECT p2.literal_puesto, p2.desc_rep, p2.dia
      FROM dim_actividad_hechos a2 JOIN dim_puestos p2 ON p2.id_sial_rol = a2.id_sial_rol
      WHERE g.situacion_revista ILIKE 'retenci%' AND a2.cuil = g.cuil AND a2.fecha_hasta IS NULL
        AND a2.id_sial_rol <> g.id_sial_rol
      ORDER BY a2.fecha_desde DESC LIMIT 1
    ) ot ON true
    WHERE g.sigla = $1 AND g.perfil = $2 AND g.especialidad = $3
    ORDER BY g.dia_num NULLS LAST, NULLIF(regexp_replace(COALESCE(g.escritorio, ''), '\\D', '', 'g'), '')::int NULLS LAST, g.codigo
  `,
    sigla,
    perfil,
    especialidad,
  )

  return rows.map((r) => ({
    codigo: r.codigo as string,
    estado: r.estado as string,
    subEstado: r.sub_estado as string | null,
    especialidadLegacy: r.especialidad_cargo as string | null,
    ocupanteNombre: r.ocupante_nombre as string | null,
    ocupanteCuil: r.ocupante_cuil as string | null,
    ocupanteIdSial: r.ocupante_id_sial as string | null,
    dia: r.dia as string | null,
    escritorio: r.escritorio as string | null,
    pouDesde: r.pou_desde as Date | null,
    situacionRevista: r.situacion_revista as string | null,
    retieneParaPuesto: r.retiene_para_puesto as string | null,
    retieneParaRep: r.retiene_para_rep as string | null,
    retieneParaDia: r.retiene_para_dia as string | null,
  }))
}

/**
 * Norma vigente (resolución) contra los cargos POU del sistema, por hospital, perfil y especialidad.
 * La norma semanal (dim_pou_ocupacion) viaja como dato informativo: es lo que Hacienda declara y paga.
 * Si todavía no hay versión vigente cargada, se usa la semanal como norma (comportamiento anterior).
 */
export async function comparacionPouService(siglas?: string[]): Promise<ComparacionPouRow[]> {
  const conFiltro = siglas && siglas.length > 0
  const params: string[][] = conFiltro ? [siglas!] : []
  const hayVigente = (await prisma.dimPouNormaVersion.count({ where: { estado: 'vigente' } })) > 0
  const k = (p: string, e: string) => `lower(unaccent(${p})) AS kp, lower(unaccent(${e})) AS ke`
  const normaSql = hayVigente
    ? `SELECT f.sigla, f.perfil_pou AS perfil, f.especialidad_pou AS especialidad, ${k('f.perfil_pou', 'f.especialidad_pou')},
              f.dotacion_diaria AS diaria, f.dotacion_semanal AS semanal, f.dotacion_diaria * 7 + f.dotacion_semanal AS dotacion
       FROM dim_pou_norma_fila f JOIN dim_pou_norma_version v ON v.id = f.version_id AND v.estado = 'vigente'
       ${conFiltro ? 'WHERE f.sigla = ANY($1)' : ''}`
    : `SELECT p.sigla, p.perfil, p.especialidad, ${k('p.perfil', 'p.especialidad')},
              p.dotacion_diaria AS diaria, p.dotacion_sem AS semanal, COALESCE(p.dotacion_total, 0) AS dotacion
       FROM dim_pou_ocupacion p ${conFiltro ? 'WHERE p.sigla = ANY($1)' : ''}`
  const sql = `
    WITH g AS (${SQL_CARGOS_POU_DIM}),
    sistema AS (
      SELECT sigla, lower(unaccent(perfil)) AS kp, lower(unaccent(especialidad)) AS ke, min(perfil) AS perfil, min(especialidad) AS especialidad,
             -- Los retenidos (ejercen otro puesto) no cubren la guardia: no cuentan en el total ni en la diferencia.
             COUNT(*) FILTER (WHERE sub_estado <> 'retenido')::int AS total,
             COUNT(*) FILTER (WHERE sub_estado = 'ocupado')::int AS ocupado,
             COUNT(*) FILTER (WHERE sub_estado = 'retenido')::int AS retenido,
             COUNT(*) FILTER (WHERE sub_estado = 'vacante' AND estado = 'vigente')::int AS vacante,
             COUNT(*) FILTER (WHERE sub_estado = 'concurso')::int AS concurso,
             COUNT(*) FILTER (WHERE estado = 'validacion_vacante')::int AS validacion,
             ARRAY[COUNT(*) FILTER (WHERE dia_num = 1), COUNT(*) FILTER (WHERE dia_num = 2), COUNT(*) FILTER (WHERE dia_num = 3),
                   COUNT(*) FILTER (WHERE dia_num = 4), COUNT(*) FILTER (WHERE dia_num = 5), COUNT(*) FILTER (WHERE dia_num = 6),
                   COUNT(*) FILTER (WHERE dia_num = 7)]::int[] AS por_dia,
             COUNT(*) FILTER (WHERE sub_estado = 'ocupado' AND dia_num IS NULL)::int AS sin_dia
      FROM g
      ${conFiltro ? 'WHERE sigla = ANY($1)' : ''}
      GROUP BY 1, 2, 3
    ),
    norma AS (${normaSql}),
    semanal AS (
      SELECT p.sigla, ${k('p.perfil', 'p.especialidad')}, p.dotacion_diaria, p.dotacion_sem, p.dotacion_total, p.activos, p.vacantes
      FROM dim_pou_ocupacion p ${conFiltro ? 'WHERE p.sigla = ANY($1)' : ''}
    )
    SELECT COALESCE(n.sigla, s.sigla) AS sigla, COALESCE(n.perfil, s.perfil) AS perfil, COALESCE(n.especialidad, s.especialidad) AS especialidad,
           COALESCE(n.dotacion, 0) AS pou_dotacion, COALESCE(w.activos, 0) AS pou_activos, COALESCE(w.vacantes, 0) AS pou_vacantes,
           w.dotacion_total AS sem_dotacion, w.dotacion_diaria AS sem_diaria, w.dotacion_sem AS sem_semanal,
           COALESCE(s.total, 0) AS sistema_total, COALESCE(s.ocupado, 0) AS sistema_ocupado, COALESCE(s.retenido, 0) AS sistema_retenido,
           COALESCE(s.vacante, 0) AS sistema_vacante, COALESCE(s.concurso, 0) AS sistema_concurso, COALESCE(s.validacion, 0) AS sistema_validacion,
           COALESCE(n.dotacion, 0) - COALESCE(s.total, 0) AS diferencia, n.sigla IS NOT NULL AS en_norma,
           n.diaria AS pou_diaria, n.semanal AS pou_sem,
           COALESCE(s.por_dia, ARRAY[0,0,0,0,0,0,0]) AS por_dia, COALESCE(s.sin_dia, 0) AS sin_dia
    FROM norma n
    FULL OUTER JOIN sistema s ON s.sigla = n.sigla AND s.kp = n.kp AND s.ke = n.ke
    LEFT JOIN semanal w ON w.sigla = COALESCE(n.sigla, s.sigla) AND w.kp = COALESCE(n.kp, s.kp) AND w.ke = COALESCE(n.ke, s.ke)
    WHERE n.sigla IS NOT NULL OR s.total + s.retenido > 0
    ORDER BY 1, 2, 3
  `

  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(sql, ...params)
  const num = (v: unknown) => (v == null ? null : Number(v))

  return rows.map((r) => ({
    sigla: r.sigla as string,
    perfil: r.perfil as string,
    especialidad: r.especialidad as string,
    pouDotacion: Number(r.pou_dotacion),
    pouActivos: Number(r.pou_activos),
    pouVacantes: Number(r.pou_vacantes),
    semanalDotacion: num(r.sem_dotacion),
    semanalDiaria: num(r.sem_diaria),
    semanalSemanal: num(r.sem_semanal),
    sistemaTotal: Number(r.sistema_total),
    sistemaOcupado: Number(r.sistema_ocupado),
    sistemaRetenido: Number(r.sistema_retenido),
    sistemaVacante: Number(r.sistema_vacante),
    sistemaConcurso: Number(r.sistema_concurso),
    sistemaValidacion: Number(r.sistema_validacion),
    diferencia: Number(r.diferencia),
    enNorma: Boolean(r.en_norma),
    pouDiaria: num(r.pou_diaria),
    pouSemanal: num(r.pou_sem),
    ocupadosPorDia: (r.por_dia as unknown[]).map(Number),
    ocupadosSinDia: Number(r.sin_dia),
  }))
}

export async function triangularPouService(sigla?: string): Promise<TriangulacionRow[]> {
  const filtroSigla = sigla ? `AND h.sigla = '${sigla.replace(/'/g, "''")}'` : ''

  // Reemplaza v_pou_triangulacion (dropeada en Fase 1 junto con agrupador/
  // unificador_puesto). Identifica cargos POU por literal_puesto LIKE '%GUARDIA%'.
  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(`
    SELECT
      h.sigla                                          AS sigla,
      c.codigo                                         AS codigo,
      c.estado::text                                   AS estado_cargo,
      c.sub_estado::text                               AS sub_estado,
      c.especialidad_legacy                            AS especialidad_legacy,
      NULL::date                                       AS fecha_vacante,
      EXISTS (
        SELECT 1 FROM concursos_cph cc WHERE cc.cargo_id = c.id
        UNION ALL
        SELECT 1 FROM concursos_ceetps ce WHERE ce.cargo_id = c.id
      )                                                AS tiene_concurso,
      CASE
        WHEN EXISTS (SELECT 1 FROM concursos_cph cc WHERE cc.cargo_id = c.id)    THEN 'cph'
        WHEN EXISTS (SELECT 1 FROM concursos_ceetps ce WHERE ce.cargo_id = c.id) THEN 'ceetps'
        ELSE NULL
      END                                              AS tipo_concurso,
      ${CASE_PERFIL}                                   AS pou_perfil,
      ${CASE_ESPECIALIDAD}                             AS pou_especialidad,
      p.dotacion_total                                 AS dotacion_total,
      p.activos                                        AS pou_activos,
      p.vacantes                                       AS pou_vacantes,
      CASE
        WHEN p.id IS NOT NULL                          THEN 'CON POU'
        WHEN UPPER(c.literal_puesto) LIKE '%SUPLENTE%' THEN 'SUPLENTE'
        WHEN ${CASE_PERFIL} IS NOT NULL                THEN 'SIN POU'
        ELSE 'SIN CLASIFICAR'
      END                                              AS estado_pou
    FROM cargos c
    JOIN hospitales h ON h.id = c.hospital_id
    LEFT JOIN dim_pou_ocupacion p
      ON  p.sigla = h.sigla
      AND p.perfil       = ${CASE_PERFIL}
      AND p.especialidad = ${CASE_ESPECIALIDAD}
    WHERE ${COND_POU_GUARDIA}
      AND c.estado IN ('vigente', 'validacion_vacante')
      AND c.deleted_at IS NULL
      ${filtroSigla}
    ORDER BY h.sigla, c.codigo
  `)

  return rows.map((r) => ({
    sigla: r.sigla as string,
    codigo: r.codigo as string,
    estadoCargo: r.estado_cargo as string,
    subEstado: r.sub_estado as string | null,
    especialidadLegacy: r.especialidad_legacy as string | null,
    fechaVacante: r.fecha_vacante as Date | null,
    tieneConcurso: Boolean(r.tiene_concurso),
    tipoConcurso: r.tipo_concurso as string | null,
    pouPerfil: r.pou_perfil as string | null,
    pouEspecialidad: r.pou_especialidad as string | null,
    dotacionTotal: r.dotacion_total != null ? Number(r.dotacion_total) : null,
    pouActivos: r.pou_activos != null ? Number(r.pou_activos) : null,
    pouVacantes: r.pou_vacantes != null ? Number(r.pou_vacantes) : null,
    estadoPou: r.estado_pou as TriangulacionRow['estadoPou'],
  }))
}

export async function listPouPorSiglaService(sigla: string): Promise<PouRow[]> {
  return prisma.dimPouOcupacion.findMany({
    where: { sigla },
    orderBy: [{ perfil: 'asc' }, { especialidad: 'asc' }],
  })
}

// ── G-J2: validación POU antes de un alta ───────────────────────────────────
// El POU (dim_pou_ocupacion, reemplazado por la carga semanal "ocupacion_pou")
// solo cubre cargos de guardia y jefaturas de unidad/sección. Para esos cargos
// el alta exige una fila POU vigente (sigla + perfil + especialidad); para el
// resto el POU no aplica y no se bloquea. Mismo mapeo literal -> perfil que
// CASE_PERFIL / CASE_ESPECIALIDAD de la comparación.
const PERFIL_ESPECIALIDAD_GUARDIA: Record<string, { perfil: string; especialidad: string | null }> =
  {
    'especialista en la guardia medico': {
      perfil: 'especialista en la guardia medico',
      especialidad: null,
    },
    'profesional guardia medico': {
      perfil: 'profesional de la guardia medico',
      especialidad: 'sin especialidad',
    },
    'kinesiologo de guardia': { perfil: 'profesional de la salud', especialidad: 'kinesiologo/a' },
    'bioquimico de guardia': { perfil: 'profesional de la salud', especialidad: 'bioquimico/a' },
    'farmaceutico de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'farmaceutico/a',
    },
    'obstetrica de guardia': { perfil: 'profesional de la salud', especialidad: 'obstetrica' },
    'psicologo de guardia': { perfil: 'profesional de la salud', especialidad: 'psicologo/a' },
    'asistente social de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'trabajador/a social',
    },
    'trabajador social de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'trabajador/a social',
    },
    'odontologo de guardia': { perfil: 'profesional de la salud', especialidad: 'odontologo/a' },
    'bacteriologo de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'bacteriologo/a',
    },
    'fonoaudiologo de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'fonoaudiologia',
    },
    'terapista ocupacional de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'terapia ocupacional',
    },
  }

/** Perfil/especialidad POU de un cargo, o null si el cargo no es de guardia/jefatura (POU no aplica). */
export function perfilEspecialidadPou(
  literalPuesto: string | null | undefined,
  especialidad: string | null | undefined,
): { perfil: string; especialidad: string } | null {
  const lit = normalizarTexto(literalPuesto ?? '')
  if (!lit) return null
  const guardia = PERFIL_ESPECIALIDAD_GUARDIA[lit]
  if (guardia) {
    return {
      perfil: guardia.perfil,
      especialidad: guardia.especialidad ?? (normalizarTexto(especialidad ?? '') || ''),
    }
  }
  if (/^jefe.*unidad/.test(lit)) return { perfil: 'jefe de unidad', especialidad: 'jefe de unidad' }
  if (/^jefe.*seccion/.test(lit))
    return { perfil: 'jefe de seccion', especialidad: 'jefe de seccion' }
  return null
}

export interface ValidacionPou {
  /** false = el cargo no es de guardia/jefatura: el POU no lo regula. */
  aplica: boolean
  existe: boolean
  perfil: string | null
  especialidad: string | null
  pouId: string | null
}

export async function validarCargoEnPouService(input: {
  sigla: string
  literalPuesto: string | null | undefined
  especialidad?: string | null
}): Promise<ValidacionPou> {
  const clave = perfilEspecialidadPou(input.literalPuesto, input.especialidad)
  if (!clave) return { aplica: false, existe: true, perfil: null, especialidad: null, pouId: null }
  const fila = await prisma.dimPouOcupacion.findFirst({
    where: { sigla: input.sigla, perfil: clave.perfil, especialidad: clave.especialidad },
    select: { id: true },
  })
  return {
    aplica: true,
    existe: !!fila,
    perfil: clave.perfil,
    especialidad: clave.especialidad,
    pouId: fila?.id ?? null,
  }
}

/** Para usar antes de un alta: lanza 422 si el cargo es de guardia/jefatura y no está en el POU vigente. */
export async function asegurarCargoEnPou(input: {
  sigla: string
  literalPuesto: string | null | undefined
  especialidad?: string | null
}): Promise<ValidacionPou> {
  const v = await validarCargoEnPouService(input)
  if (v.aplica && !v.existe) {
    throw new AppError(
      'VALIDATION_ERROR',
      `El cargo (${v.perfil} / ${v.especialidad || 'sin especialidad'}) no existe en el POU vigente de ${input.sigla}`,
      422,
      v,
    )
  }
  return v
}

export async function listHospitalesPouService(): Promise<string[]> {
  const rows = await prisma.dimPouOcupacion.findMany({
    distinct: ['sigla'],
    select: { sigla: true },
    orderBy: { sigla: 'asc' },
  })
  return rows.map((r) => r.sigla)
}

export async function compararPouService(siglas: string[]): Promise<PouRow[]> {
  return prisma.dimPouOcupacion.findMany({
    where: { sigla: { in: siglas } },
    orderBy: [{ perfil: 'asc' }, { especialidad: 'asc' }, { sigla: 'asc' }],
  })
}

// ── Carga de estructura (módulo admin) ──────────────────────────────────────
// Reemplaza toda la tabla `pou` desde el Excel mensual "Ocupacion_POU" que
// emite RRHH. El archivo real trae 5 hojas; solo "Base" es la fuente (las
// otras son detalle persona por persona, resúmenes o reportes de diferencia
// entre períodos — puerto literal de ese hallazgo, ver pouColumnMapping.js en
// la app vieja). La columna "Vacantes" aparece dos veces en "Base" — se toma
// la primera ocurrencia (columna 10), la segunda (columna 14) se descarta a
// propósito, igual que en la app vieja.

const SHEET_NAME = 'base'
const LOTE_UPLOAD = 500

const COLUMN_MAPPING: {
  header: string
  field: keyof Prisma.DimPouOcupacionCreateManyInput
  tipo: 'string' | 'int'
  occurrence?: number
}[] = [
  { header: 'SIGLA', field: 'sigla', tipo: 'string' },
  { header: 'Descrip. Sigla', field: 'descripcionSigla', tipo: 'string' },
  { header: 'PERFIL', field: 'perfil', tipo: 'string' },
  { header: 'ESPECIALIDAD', field: 'especialidad', tipo: 'string' },
  { header: 'Dotación Diaria', field: 'dotacionDiaria', tipo: 'int' },
  { header: 'Dotación Sem', field: 'dotacionSem', tipo: 'int' },
  { header: 'Dotación Total', field: 'dotacionTotal', tipo: 'int' },
  { header: 'Activos', field: 'activos', tipo: 'int' },
  { header: 'Técnicos', field: 'tecnicos', tipo: 'int' },
  { header: 'Vacantes', field: 'vacantes', tipo: 'int', occurrence: 1 },
]

const MAX_LENGTH: Partial<Record<string, number>> = {
  sigla: 10,
  descripcionSigla: 100,
  perfil: 50,
  especialidad: 100,
}

function normalizeCell(raw: unknown, tipo: 'string' | 'int'): string | number | null {
  if (raw === null || raw === undefined || raw === '') return null
  if (tipo === 'int') {
    const n = parseInt(String(raw).trim(), 10)
    return Number.isNaN(n) ? null : n
  }
  const s = String(raw).trim()
  return s === '' ? null : s
}

// Resuelve, para cada campo del mapeo, en qué columna está — por "ocurrencia N
// del header" en vez de nombre puro, porque "Vacantes" aparece dos veces.
function resolveColumns(
  headerRow: unknown[],
): { mapping: (typeof COLUMN_MAPPING)[number]; colIndex: number | null }[] {
  const seen = new Map<string, number>()
  const indexByHeaderOccurrence = new Map<string, number>() // `${header}#${occurrence}` -> colIndex
  headerRow.forEach((raw, colIndex) => {
    const header = String(raw ?? '').trim()
    if (!header) return
    const occurrence = (seen.get(header) ?? 0) + 1
    seen.set(header, occurrence)
    indexByHeaderOccurrence.set(`${header}#${occurrence}`, colIndex)
  })

  return COLUMN_MAPPING.map((mapping) => ({
    mapping,
    colIndex: indexByHeaderOccurrence.get(`${mapping.header}#${mapping.occurrence ?? 1}`) ?? null,
  }))
}

export interface PouCarga {
  id: string
  archivo: string
  filas: number
  usuarioId: string | null
  createdAt: Date
}

export async function listPouCargasService(): Promise<PouCarga[]> {
  return prisma.$queryRaw<PouCarga[]>`
    SELECT pc.id, pc.archivo, pc.filas, pc.usuario_id AS "usuarioId", pc.created_at AS "createdAt",
           u.username
    FROM pou_cargas pc
    LEFT JOIN dim_usuarios u ON u.id = pc.usuario_id
    ORDER BY pc.created_at DESC
    LIMIT 20
  `
}

export async function reemplazarPouService(
  buffer: Buffer,
  nombreArchivo: string,
  usuarioId?: string,
): Promise<{ filas: number }> {
  const wb = XLSX.read(buffer, { type: 'buffer' })
  if (!wb.SheetNames.length) throw AppError.badRequest('El archivo no tiene ninguna hoja')

  const sheetName = wb.SheetNames.find((n) => n.trim().toLowerCase() === SHEET_NAME)
  if (!sheetName) {
    throw AppError.badRequest(
      `El archivo no tiene una hoja llamada "Base" (hojas encontradas: ${wb.SheetNames.join(', ')})`,
    )
  }
  const filasCrudas = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' })
  if (filasCrudas.length < 2) throw AppError.badRequest('La hoja "Base" no tiene filas de datos')

  const resolved = resolveColumns(filasCrudas[0]!)
  const faltantesHeader = resolved.filter((r) => r.colIndex === null).map((r) => r.mapping.header)
  if (faltantesHeader.length) {
    throw AppError.badRequest(`Faltan columnas en la hoja "Base": ${faltantesHeader.join(', ')}`)
  }

  const filas: Prisma.DimPouOcupacionCreateManyInput[] = []
  const vistos = new Set<string>()

  // La fila 1 es el header; el resto son datos (numeroFila = 1-based, igual que el Excel).
  for (let i = 1; i < filasCrudas.length; i++) {
    const fila = filasCrudas[i]!
    const numeroFila = i + 1
    const valores: Record<string, string | number | null> = {}
    for (const { mapping, colIndex } of resolved) {
      valores[mapping.field] = normalizeCell(fila[colIndex!], mapping.tipo)
    }

    // A21-10: normalizar los campos de texto de negocio (minúscula/sin tilde)
    // ANTES del dedup y la validación, para que el colapso por casing sea
    // consistente. La sigla se deja como código (solo trim de normalizeCell).
    for (const campo of ['perfil', 'especialidad', 'descripcionSigla'] as const) {
      if (typeof valores[campo] === 'string')
        valores[campo] = normalizarTexto(valores[campo] as string) || null
    }

    // Fila vacía (las 3 columnas clave sin datos) — se descarta en silencio, igual que la app vieja.
    if (!valores.sigla && !valores.perfil && !valores.especialidad) continue

    const faltantes = (['sigla', 'perfil', 'especialidad'] as const).filter(
      (k) => valores[k] === null,
    )
    if (faltantes.length) {
      throw AppError.badRequest(
        `Fila ${numeroFila}: faltan columnas obligatorias (${faltantes.join(', ')})`,
      )
    }
    for (const [campo, max] of Object.entries(MAX_LENGTH)) {
      const v = valores[campo]
      if (typeof v === 'string' && v.length > max!) {
        throw AppError.badRequest(`Fila ${numeroFila}: "${campo}" excede el largo máximo (${max})`)
      }
    }

    const key = `${valores.sigla}::${valores.perfil}::${valores.especialidad}`
    if (vistos.has(key)) {
      throw AppError.badRequest(
        `Fila ${numeroFila}: combinación sigla+perfil+especialidad duplicada en el archivo (${key})`,
      )
    }
    vistos.add(key)

    filas.push({
      // A21-10: perfil/especialidad/descripcionSigla ya vienen normalizados
      // (arriba, antes del dedup); sigla se deja como código.
      sigla: valores.sigla as string,
      descripcionSigla: valores.descripcionSigla as string | null,
      perfil: valores.perfil as string,
      especialidad: valores.especialidad as string,
      dotacionDiaria: valores.dotacionDiaria as number | null,
      dotacionSem: valores.dotacionSem as number | null,
      dotacionTotal: valores.dotacionTotal as number | null,
      activos: valores.activos as number | null,
      tecnicos: valores.tecnicos as number | null,
      vacantes: valores.vacantes as number | null,
    })
  }

  if (filas.length === 0) throw AppError.badRequest('El archivo no tiene filas de datos válidas')

  // Sin $transaction envolvente a propósito — mismo criterio que
  // reemplazarOrganigramaService: son miles de filas potenciales y el timeout
  // default de una transacción interactiva de Prisma es 5s.
  await prisma.dimPouOcupacion.deleteMany()
  for (let i = 0; i < filas.length; i += LOTE_UPLOAD) {
    await prisma.dimPouOcupacion.createMany({ data: filas.slice(i, i + LOTE_UPLOAD) })
  }

  await prisma.$executeRaw`
    INSERT INTO pou_cargas (archivo, filas, usuario_id)
    VALUES (${nombreArchivo}, ${filas.length}, ${usuarioId ?? null}::uuid)
  `

  return { filas: filas.length }
}
