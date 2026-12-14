import { Prisma } from '@prisma/client'
import { prisma } from '../../../shared/prisma.js'
import { clasificarGestionablesBulk } from './gestionables.js'
import { codigosMapeoPorRol } from './mapeo-msgc.js'

const LOTE = 500
/** Un código de 1 a 3 dígitos es el número de carrera, nunca un código de cargo. */
const ES_CARRERA = /^[0-9]{1,3}$/

export interface PuestoEnPadron {
  idSialRol: string
  cuil: string | null
  situacionRevista: string | null
  codigoRegistro: string | null
  literalPuesto: string | null
  especialidad: string | null
  efector: string | null
  /** El padrón lo trae vigente (cargo_hasta vacío o futuro). El padrón es ley: debe tener actividad abierta. */
  vigente?: boolean
}

export interface ActividadAAbrir {
  idSialRol: string
  cuil: string | null
  situacionRevista: string | null
  codigoCargo: string | null
  origenCodigo: 'ultima_actividad' | 'mapeo' | 'sin_codigo'
  /** Sin código y gestionable: queda vacío y se genera una incidencia. */
  conIncidencia: boolean
  /** Qu� justifica abrirla: documento de respaldo del puesto y/o concurso abierto cargado desde los Excel. */
  justificacion: Justificacion
}

export interface Justificacion {
  documento: string | null
  /** Columna de dim_puestos de la que sale el documento. */
  documentoColumna: string | null
  concurso: string | null
}

/** Puesto que no se abri� por no tener justificaci�n (ni documento ni concurso abierto). */
export interface PuestoSinJustificar { idSialRol: string; categoria: CategoriaSinAbierta }

type Db = Pick<typeof prisma, '$queryRaw' | 'dimActividadHechos' | 'dimIncidencia'>

export type CategoriaSinAbierta = 'sin_actividad' | 'cerradas_mismo_dia' | 'historial_cerrado'

/**
 * Clasifica puestos que no tienen actividad abierta: sin ninguna actividad, con solo actividades abiertas
 * y cerradas el mismo d�a (artefacto de la carga), o con historial cerrado con fecha real.
 */
export async function clasificarSinAbierta(ids: string[], db: Db = prisma): Promise<Map<string, CategoriaSinAbierta>> {
  const out = new Map<string, CategoriaSinAbierta>(ids.map((id) => [id, 'sin_actividad']))
  for (let i = 0; i < ids.length; i += LOTE) {
    const r = await db.$queryRaw<{ id_sial_rol: string; total: number; mismo_dia: number }[]>(Prisma.sql`
      SELECT id_sial_rol, count(*)::int AS total,
             count(*) FILTER (WHERE fecha_hasta = fecha_desde)::int AS mismo_dia
      FROM dim_actividad_hechos WHERE id_sial_rol IN (${Prisma.join(ids.slice(i, i + LOTE))})
      GROUP BY id_sial_rol`)
    for (const f of r) out.set(f.id_sial_rol, f.total === f.mismo_dia ? 'cerradas_mismo_dia' : 'historial_cerrado')
  }
  return out
}

/**
 * Justificaci�n de un puesto: documento de respaldo en dim_puestos (doc_respald_alta, si no sr_doc_respald,
 * si no doc_resp) y/o un concurso abierto (no_iniciado, autorizado, activo) cargado desde los Excel, ya sea
 * porque su id_sial_rol es la baja del concurso o porque la persona designada tiene el CUIL del puesto.
 */
export async function justificarPuestos(puestos: PuestoEnPadron[], db: Db = prisma): Promise<Map<string, Justificacion>> {
  const out = new Map<string, Justificacion>()
  for (let i = 0; i < puestos.length; i += LOTE) {
    const lote = puestos.slice(i, i + LOTE)
    const r = await db.$queryRaw<{ id: string; doc: string | null; doc_col: string | null; concurso: string | null }[]>(Prisma.sql`
      SELECT x.id,
        COALESCE(NULLIF(btrim(pu.doc_respald_alta), ''), NULLIF(btrim(pu.sr_doc_respald), ''), NULLIF(btrim(pu.doc_resp), '')) AS doc,
        CASE WHEN NULLIF(btrim(pu.doc_respald_alta), '') IS NOT NULL THEN 'doc_respald_alta'
             WHEN NULLIF(btrim(pu.sr_doc_respald), '') IS NOT NULL THEN 'sr_doc_respald'
             WHEN NULLIF(btrim(pu.doc_resp), '') IS NOT NULL THEN 'doc_resp' END AS doc_col,
        (SELECT c.estado::text || ' ' || COALESCE(NULLIF(c.ee_concurso, ''), c.id::text)
         FROM dim_concurso c
         LEFT JOIN dim_concurso_cph cph ON cph.concurso_id = c.id
         LEFT JOIN dim_concurso_ceetps ce ON ce.concurso_id = c.id
         LEFT JOIN personas pe ON pe.id = ce.persona_designada_id
         WHERE c.estado::text IN ('no_iniciado', 'autorizado', 'activo')
           AND (c.id_sial_rol_baja = x.id
                OR (x.cuil IS NOT NULL AND x.cuil <> '' AND (cph.designado_ref_cuil = x.cuil OR ce.designado_ref_cuil = x.cuil OR pe.cuil = x.cuil)))
         LIMIT 1) AS concurso
      FROM unnest(${lote.map((p) => p.idSialRol)}::text[], ${lote.map((p) => p.cuil ?? '')}::text[]) AS x(id, cuil)
      LEFT JOIN dim_puestos pu ON pu.id_sial_rol = x.id`)
    for (const f of r) out.set(f.id, { documento: f.doc, documentoColumna: f.doc_col, concurso: f.concurso })
  }
  return out
}

/**
 * Para los puestos presentes en el padrón que no tienen actividad abierta, arma la actividad a abrir.
 * Código: el de su última actividad con código de cargo real; si no hay, el del mapeo MSGC;
 * si tampoco, queda vacío (con incidencia si es gestionable). Nunca el número de carrera.
 */
export async function planificarActividadesFaltantes(
  puestos: PuestoEnPadron[],
  db: Db = prisma,
  sinJustificar: PuestoSinJustificar[] = [],
): Promise<ActividadAAbrir[]> {
  const porId = new Map(puestos.filter((p) => p.idSialRol).map((p) => [p.idSialRol, p]))
  const ids = [...porId.keys()]
  const abiertas = new Set<string>()
  for (let i = 0; i < ids.length; i += LOTE) {
    const r = await db.dimActividadHechos.findMany({
      where: { idSialRol: { in: ids.slice(i, i + LOTE) }, fechaHasta: null },
      select: { idSialRol: true },
    })
    for (const a of r) abiertas.add(a.idSialRol)
  }
  const sinAbierta = ids.filter((id) => !abiertas.has(id))
  if (!sinAbierta.length) return []
  const categorias = await clasificarSinAbierta(sinAbierta, db)
  // El padrón es ley (Jorge, 11/12/2026): un puesto vigente en el padrón se reabre aunque tenga historial cerrado
  // (vuelve con otra fecha de alta, o una baja semanal lo cerró y el padrón lo sigue trayendo).
  const candidatos = sinAbierta.filter((id) => categorias.get(id) !== 'historial_cerrado' || porId.get(id)!.vigente === true)
  if (!candidatos.length) return []
  // Se abre con justificación: el padrón lo trae vigente, o tiene documento de respaldo o concurso abierto.
  const justif = await justificarPuestos(candidatos.map((id) => porId.get(id)!), db)
  const faltantes = candidatos.filter((id) => {
    const j = justif.get(id)
    const ok = porId.get(id)!.vigente === true || (!!j && (!!j.documento || !!j.concurso))
    if (!ok) sinJustificar.push({ idSialRol: id, categoria: categorias.get(id)! })
    return ok
  })
  if (!faltantes.length) return []

  const ultimoCodigo = new Map<string, string>()
  for (let i = 0; i < faltantes.length; i += LOTE) {
    const r = await db.dimActividadHechos.findMany({
      where: { idSialRol: { in: faltantes.slice(i, i + LOTE) }, codigoCargo: { not: null } },
      select: { idSialRol: true, codigoCargo: true, fechaDesde: true, id: true },
      orderBy: [{ fechaDesde: 'desc' }, { id: 'desc' }],
    })
    for (const a of r) {
      if (a.codigoCargo && !ES_CARRERA.test(a.codigoCargo) && !ultimoCodigo.has(a.idSialRol)) {
        ultimoCodigo.set(a.idSialRol, a.codigoCargo)
      }
    }
  }
  // El código anterior no se reusa si hoy lo ocupa otra persona (el cargo ya se reasignó).
  const codigosPrevios = [...new Set(ultimoCodigo.values())]
  for (let i = 0; i < codigosPrevios.length; i += LOTE) {
    const r = await db.dimActividadHechos.findMany({
      where: { codigoCargo: { in: codigosPrevios.slice(i, i + LOTE) }, fechaHasta: null },
      select: { codigoCargo: true, idSialRol: true },
    })
    const ocupados = new Map(r.map((a) => [a.codigoCargo, a.idSialRol]))
    for (const [rol, cod] of ultimoCodigo) if (ocupados.has(cod) && ocupados.get(cod) !== rol) ultimoCodigo.delete(rol)
  }
  const sinUltimo = faltantes.filter((id) => !ultimoCodigo.has(id))
  const mapeo = sinUltimo.length ? await codigosMapeoPorRol(sinUltimo) : new Map<string, string>()
  const sinCodigo = sinUltimo.filter((id) => !mapeo.has(id))
  const clasif = sinCodigo.length
    ? await clasificarGestionablesBulk(
        sinCodigo.map((id) => ({ id, codigoRegistro: porId.get(id)!.codigoRegistro, literalPuesto: porId.get(id)!.literalPuesto })),
      )
    : new Map<string, string | null>()

  return faltantes.map((id) => {
    const p = porId.get(id)!
    const ultimo = ultimoCodigo.get(id)
    const map = mapeo.get(id)
    const codigoCargo = ultimo ?? map ?? null
    return {
      idSialRol: id,
      cuil: p.cuil || null,
      situacionRevista: p.situacionRevista,
      codigoCargo,
      origenCodigo: ultimo ? 'ultima_actividad' : map ? 'mapeo' : 'sin_codigo',
      justificacion: justif.get(id)!,
      conIncidencia: codigoCargo === null && !!p.efector && !!clasif.get(id),
    }
  })
}

/**
 * Abre las actividades planificadas (fecha_hasta NULL). Re-verifica las abiertas y usa skipDuplicates
 * por el índice único parcial de una actividad abierta por id_sial_rol. Devuelve las filas creadas.
 */
export async function abrirActividadesFaltantes(
  plan: ActividadAAbrir[],
  fechaDesde: Date,
  db: Db = prisma,
): Promise<number> {
  let creadas = 0
  for (let i = 0; i < plan.length; i += LOTE) {
    const lote = plan.slice(i, i + LOTE)
    const abiertas = await db.dimActividadHechos.findMany({
      where: { idSialRol: { in: lote.map((a) => a.idSialRol) }, fechaHasta: null },
      select: { idSialRol: true },
    })
    const set = new Set(abiertas.map((a) => a.idSialRol))
    const data = lote.filter((a) => !set.has(a.idSialRol)).map((a) => ({
      idSialRol: a.idSialRol, cuil: a.cuil, situacionRevista: a.situacionRevista,
      codigoCargo: a.codigoCargo, fechaDesde, fechaHasta: null as Date | null,
    }))
    if (data.length) creadas += (await db.dimActividadHechos.createMany({ data, skipDuplicates: true })).count
  }
  return creadas
}

/** Incidencia 'puesto_nuevo_gestionable' para los puestos que quedaron sin código y la necesitan (sin duplicar). */
export async function crearIncidenciasFaltantes(
  plan: ActividadAAbrir[],
  puestos: Map<string, PuestoEnPadron>,
  sesionId: string,
  db: Db = prisma,
): Promise<number> {
  const ids = plan.filter((a) => a.conIncidencia).map((a) => a.idSialRol)
  if (!ids.length) return 0
  const previas = await db.dimIncidencia.findMany({
    where: { idSialRol: { in: ids }, tipo: 'puesto_nuevo_gestionable' },
    select: { idSialRol: true },
  })
  const conPrevia = new Set(previas.map((r) => r.idSialRol))
  const data = ids.filter((id) => !conPrevia.has(id)).map((id) => {
    const p = puestos.get(id)!
    return {
      tipo: 'puesto_nuevo_gestionable' as const, sesionId, idSialRol: id,
      codigoRegistro: p.codigoRegistro ?? '', efector: p.efector!, literalPuesto: p.literalPuesto ?? '',
      especialidad: p.especialidad, cuil: p.cuil || null,
    }
  })
  if (!data.length) return 0
  return (await db.dimIncidencia.createMany({ data, skipDuplicates: true })).count
}
