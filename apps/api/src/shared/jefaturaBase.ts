import type { Prisma, PrismaClient } from '@prisma/client'

// Vínculo jefatura <-> cargo base de CEETPS (ENF, TEC) y SGAII: el jefe tiene dos cargos activos. La jefatura (-J-)
// lleva la actividad abierta y el cargo base queda Vigente + Ocupado, vinculado por dim_ceetps_jefatura_base.
// EG (escalafón general) no tiene base: solo la jefatura.
type Db = Prisma.TransactionClient | PrismaClient
/** Delegado mínimo de dim_ceetps_jefatura_base (no depende de que el cliente Prisma local esté regenerado). */
interface DelegadoJefaturaBase {
  findMany(args: {
    where: { codigoBase: { in: string[] } }
    select: { codigoJefatura: true; codigoBase: true }
  }): Promise<{ codigoJefatura: string; codigoBase: string }[]>
}

/**
 * Jefaturas CEETPS/SGAII/EG y cargos EG: se designan, no se concursan (solo se concursa el base).
 * Las jefaturas CPH (CPH-J-*) sí se concursan, por eso el prefijo exige ENF-J / TEC-J / SGAII-J / EG-J / EG.
 */
const NO_CONCURSABLE_RE = /^(ENF-J|TEC-J|SGAII-J|EG-J|EG)-/i

export function esCargoNoConcursable(codigoCargo: string | null | undefined): boolean {
  return !!codigoCargo && NO_CONCURSABLE_RE.test(codigoCargo.trim())
}

/**
 * De los códigos dados, los que son cargo base vinculado cuya jefatura tiene hoy un ocupante abierto
 * (fila abierta en dim_actividad_hechos). Esos no pueden pasar a Vacante. Si la jefatura se libera,
 * el base vuelve a la regla normal. 2 consultas como máximo, sin importar la cantidad.
 */
export async function basesConJefaturaOcupada(db: Db, codigosBase: string[]): Promise<Set<string>> {
  const codigos = [...new Set(codigosBase.filter(Boolean))]
  if (codigos.length === 0) return new Set()
  const vinculos = await (db as unknown as { dimCeetpsJefaturaBase: DelegadoJefaturaBase }).dimCeetpsJefaturaBase.findMany({
    where: { codigoBase: { in: codigos } },
    select: { codigoJefatura: true, codigoBase: true },
  })
  if (vinculos.length === 0) return new Set()
  const abiertas = await db.dimActividadHechos.findMany({
    where: { codigoCargo: { in: vinculos.map((v) => v.codigoJefatura) }, fechaHasta: null },
    select: { codigoCargo: true },
  })
  const jefaturasOcupadas = new Set(abiertas.map((a) => a.codigoCargo))
  return new Set(vinculos.filter((v) => jefaturasOcupadas.has(v.codigoJefatura)).map((v) => v.codigoBase))
}
