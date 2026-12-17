// El padrón es ley (Jorge, 11/12/2026): la situación de revista de la actividad abierta es la del padrón, y toda
// retención de cargo tiene su cargo de reemplazo (R-<código>, o <código>-TTR en conducción).
import { Prisma } from '@prisma/client'
import { prisma } from '../../../shared/prisma.js'
import { codigoReemplazo, esCodigoReemplazo, tipoOrigenReemplazo } from '../../../shared/codigoReemplazo.js'
import { esSituacionRetencion } from '../../../shared/situacionRevista.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../../shared/dimCargoEstados.js'

const LOTE = 2000
type Db = Pick<typeof prisma, '$executeRaw' | 'dimActividadHechos' | 'dimCargos'>

/** Pone en la actividad abierta de cada rol la situación de revista del padrón. Devuelve las filas cambiadas. */
export async function alinearRevistaConPadron(filas: { idSialRol: string; sitRev: string | null }[], db: Db = prisma): Promise<number> {
  const conDato = filas.filter((f) => f.idSialRol && f.sitRev)
  let cambiadas = 0
  for (let i = 0; i < conDato.length; i += LOTE) {
    const lote = conDato.slice(i, i + LOTE)
    cambiadas += await db.$executeRaw(Prisma.sql`
      UPDATE dim_actividad_hechos a SET situacion_revista = v.sr
      FROM (VALUES ${Prisma.join(lote.map((f) => Prisma.sql`(${f.idSialRol}, ${f.sitRev})`))}) AS v(rol, sr)
      WHERE a.id_sial_rol = v.rol AND a.fecha_hasta IS NULL
        AND lower(unaccent(btrim(coalesce(a.situacion_revista, '')))) <> lower(unaccent(btrim(v.sr)))`)
  }
  return cambiadas
}

/** Crea el cargo de reemplazo (R-/TTR, Vigente/Vacante) de cada cargo retenido según el padrón que no lo tenga. */
/**
 * Un reemplazo R-/TTR solo existe si alguien lo ocupa o si tiene un concurso (Jorge, 15/12/2026). Se borran los
 * vacantes que nunca tuvieron ocupante, sin concurso y sin otra referencia (mapeo, repartición, etiquetas,
 * incidencias, gestiones). Devuelve cuántos borró.
 */
export async function limpiarReemplazosVacantes(db: Db = prisma): Promise<number> {
  return db.$executeRaw(Prisma.sql`
    DELETE FROM dim_cargos c
    WHERE (c.codigo_cargo LIKE 'R-%' OR c.codigo_cargo LIKE '%-TTR' OR c.codigo_cargo LIKE 'TTR-%')
      AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos a WHERE a.codigo_cargo = c.codigo_cargo)
      AND NOT EXISTS (SELECT 1 FROM dim_concurso co WHERE co.codigo_cargo = c.codigo_cargo)
      AND NOT EXISTS (SELECT 1 FROM dim_mapeo_cargo m WHERE m.codigo_cargo = c.codigo_cargo)
      AND NOT EXISTS (SELECT 1 FROM dim_cargos_reparticion r WHERE r.codigo_cargo = c.codigo_cargo)
      AND NOT EXISTS (SELECT 1 FROM dim_etiquetas_cargo e WHERE e.codigo_cargo = c.codigo_cargo)
      AND NOT EXISTS (SELECT 1 FROM dim_incidencias i WHERE i.codigo_cargo = c.codigo_cargo)
      AND NOT EXISTS (SELECT 1 FROM dim_gestiones_concurso g WHERE g.codigo_cargo = c.codigo_cargo)`)
}

/** @deprecated La carga ya no crea reemplazos (ver limpiarReemplazosVacantes); se conserva para la retención manual. */
export async function asegurarReemplazosDeRetenciones(filas: { idSialRol: string; sitRev: string | null }[], db: Db = prisma): Promise<string[]> {
  const roles = filas.filter((f) => esSituacionRetencion(f.sitRev)).map((f) => f.idSialRol)
  const creados: string[] = []
  for (let i = 0; i < roles.length; i += LOTE) {
    const acts = await db.dimActividadHechos.findMany({
      where: { idSialRol: { in: roles.slice(i, i + LOTE) }, fechaHasta: null, codigoCargo: { not: null } },
      select: { codigoCargo: true },
    })
    const retenidos = [...new Set(acts.map((a) => a.codigoCargo!).filter((c) => !esCodigoReemplazo(c)))]
    if (!retenidos.length) continue
    const reemplazos = new Map(retenidos.map((c) => [codigoReemplazo(c), c]))
    const existentes = new Set((await db.dimCargos.findMany({
      where: { codigoCargo: { in: [...reemplazos.keys()] } }, select: { codigoCargo: true },
    })).map((c) => c.codigoCargo))
    const faltan = [...reemplazos].filter(([r]) => !existentes.has(r))
    if (!faltan.length) continue
    const bases = new Map((await db.dimCargos.findMany({ where: { codigoCargo: { in: faltan.map(([, b]) => b) } } })).map((c) => [c.codigoCargo, c]))
    const data = faltan.flatMap(([r, b]) => {
      const base = bases.get(b)
      if (!base) return []
      return [{
        codigoCargo: r, codigoRegistro: base.codigoRegistro, tipoCargoid: base.tipoCargoid, especialidadId: base.especialidadId,
        efector: base.efector, modalidad: base.modalidad, jornadaEnfermeria: base.jornadaEnfermeria,
        literalPuestoLegacy: base.literalPuestoLegacy, especialidadLegacy: base.especialidadLegacy,
        estado: DIM_CARGO_ESTADO.VIGENTE, subEstado: DIM_CARGO_SUB_ESTADO.VACANTE,
        tipoOrigen: tipoOrigenReemplazo(b), cargoRetenidoCodigo: b, cargoBaseCodigo: base.cargoBaseCodigo ?? b,
      }]
    })
    if (data.length) {
      await db.dimCargos.createMany({ data, skipDuplicates: true })
      creados.push(...data.map((d) => d.codigoCargo))
    }
  }
  return creados
}
