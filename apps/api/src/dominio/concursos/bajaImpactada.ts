// ¿La baja que origina el concurso ya impactó en las bajas semanales (Bajas Salud de la carga semanal)?
// Regla de Jorge (10/12/2026): sin la baja impactada, el concurso no sale de la etapa 1 ni se manda a autorizar.
// Las bajas semanales quedan en dim_puestos (bajas_exist = fecha de la carga, doc_resp_baja = documento de baja).
// Se reconoce la baja por el id_sial_rol de la persona (decisión de Jorge, 11/12/2026): el documento de baja de la carga
// semanal trae la resolución, no el expediente, así que no sirve para cruzar.
import { prisma } from '../../shared/prisma.js'

/** Motivos de concurso que nacen de una baja (la retención no: la persona conserva el cargo). */
export const MOTIVOS_CON_BAJA = new Set(['baja', 'alta_por_baja'])

/**
 * Expediente normalizado para comparar: sin espacios ni guiones de relleno y en mayúsculas, reducido a "AÑO-NÚMERO"
 * cuando se puede leer ("EX-2026-046624599- -GCABA-HGAIP" -> "2026-46624599"). Si no tiene ese formato, el texto
 * en mayúsculas sin espacios. Vacío -> null.
 */
export function normalizarExpediente(valor: string | null | undefined): string | null {
  const s = (valor ?? '').toUpperCase().replace(/\s+/g, '')
  if (!s) return null
  const m = /(\d{4})-0*(\d{5,})/.exec(s)
  return m ? `${m[1]}-${m[2]}` : s
}

type Db = Pick<typeof prisma, 'dimPuestos'> & Partial<Pick<typeof prisma, 'bajaSialRegistro'>>
/** Origen "CARGO POU" del Excel: regularización/retención del cargo POU, no hay baja que esperar. */
const SIN_BAJA_QUE_ESPERAR = new Set(['CARGOPOU'])
export async function bajaImpactadaEnSemanales(
  c: { motivoOrigen: string | null; idSialRolBaja: string | null; eeBaja: string | null },
  db: Db = prisma,
): Promise<{ aplica: boolean; impactada: boolean; idSialRol?: string | null }> {
  if (!MOTIVOS_CON_BAJA.has(c.motivoOrigen ?? '')) return { aplica: false, impactada: true }
  const rol = (c.idSialRolBaja ?? '').trim()
  if (/^\d{6,}-\d+$/.test(rol)) {
    const p = await db.dimPuestos.findUnique({ where: { idSialRol: rol }, select: { bajasExist: true } })
    if (p?.bajasExist) return { aplica: true, impactada: true, idSialRol: rol }
    // Bajas SIAL también confirma la baja (misma regla que el Actualizador de concursos).
    const sial = db.bajaSialRegistro ? await db.bajaSialRegistro.findFirst({ where: { cargo: rol }, select: { id: true } }) : null
    if (sial) return { aplica: true, impactada: true, idSialRol: rol }
    return { aplica: true, impactada: false, idSialRol: rol }
  }
  // Sin rol de baja: el documento del concurso puede ser la resolución de la baja (RESOL/4860/MSGC/2026), que es lo que
  // trae la carga semanal en doc_resp_baja. Se acepta solo si coincide con una única baja semanal.
  const doc = (c.eeBaja ?? '').trim()
  if (SIN_BAJA_QUE_ESPERAR.has(normalizarExpediente(doc) ?? '')) return { aplica: false, impactada: true }
  if (doc && !/^EX-/i.test(doc)) {
    const ps = await db.dimPuestos.findMany({
      where: { docRespBaja: { equals: doc, mode: 'insensitive' }, bajasExist: { not: null } },
      select: { idSialRol: true }, take: 2,
    })
    if (ps.length === 1) return { aplica: true, impactada: true, idSialRol: ps[0].idSialRol }
  }
  return { aplica: true, impactada: false }
}
export const MENSAJE_BAJA_SIN_IMPACTAR =
  'La baja todavía no impactó en las bajas semanales: el concurso no puede pasar a la etapa 2 ni mandarse a autorizar hasta que la baja figure en la carga semanal.'
