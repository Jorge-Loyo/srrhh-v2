// ¿La baja que origina el concurso ya impactó en las bajas semanales (Bajas Salud de la carga semanal)?
// Regla de Jorge (10/12/2026): sin la baja impactada, el concurso no sale de la etapa 1 ni se manda a autorizar.
// Las bajas semanales quedan en dim_puestos (bajas_exist = fecha de la carga, doc_resp_baja = documento de baja).
// Se reconoce la baja por el id_sial_rol de la persona o por el número del expediente de baja dentro del documento.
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

/** Número del expediente sin el año ("2026-46624599" -> "46624599"); los documentos de baja lo traen sin año. */
function numeroExpediente(normalizado: string | null): string | null {
  const m = normalizado ? /-(\d{5,})$/.exec(normalizado) : null
  return m ? m[1] : null
}

type Db = Pick<typeof prisma, 'dimPuestos'>

export async function bajaImpactadaEnSemanales(
  c: { motivoOrigen: string | null; idSialRolBaja: string | null; eeBaja: string | null },
  db: Db = prisma,
): Promise<{ aplica: boolean; impactada: boolean }> {
  if (!MOTIVOS_CON_BAJA.has(c.motivoOrigen ?? '')) return { aplica: false, impactada: true }
  const rol = (c.idSialRolBaja ?? '').trim()
  if (/^\d{6,}-\d+$/.test(rol)) {
    const p = await db.dimPuestos.findUnique({ where: { idSialRol: rol }, select: { bajasExist: true } })
    if (p?.bajasExist) return { aplica: true, impactada: true }
  }
  const num = numeroExpediente(normalizarExpediente(c.eeBaja))
  if (num) {
    const p = await db.dimPuestos.findFirst({ where: { bajasExist: { not: null }, docRespBaja: { contains: num } }, select: { idSialRol: true } })
    if (p) return { aplica: true, impactada: true }
  }
  return { aplica: true, impactada: false }
}

export const MENSAJE_BAJA_SIN_IMPACTAR =
  'La baja todavía no impactó en las bajas semanales: el concurso no puede pasar a la etapa 2 ni mandarse a autorizar hasta que la baja figure en la carga semanal.'
