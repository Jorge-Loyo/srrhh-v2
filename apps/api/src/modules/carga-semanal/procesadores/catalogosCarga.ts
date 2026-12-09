// Siglas de dim_efectores y códigos de dim_carreras vigentes, para no romper las FK al aplicar la carga.
// Un valor del Excel que no está en el catálogo (p. ej. una repartición nueva del árbol) se guarda vacío
// en las columnas con FK, en vez de abortar toda la carga semanal.
import { prisma } from '../../../shared/prisma.js'

export interface CatalogosCarga {
  siglas: Set<string>
  carreras: Set<string>
}

export async function cargarCatalogosCarga(db: Pick<typeof prisma, 'dimEfectores' | 'dimCarreras'> = prisma): Promise<CatalogosCarga> {
  const [efectores, carreras] = await Promise.all([
    db.dimEfectores.findMany({ select: { sigla: true } }),
    db.dimCarreras.findMany({ select: { codigoRegistro: true } }),
  ])
  return {
    siglas: new Set(efectores.map((e) => e.sigla)),
    carreras: new Set(carreras.map((c) => c.codigoRegistro)),
  }
}

/** La sigla si está en dim_efectores; si no, null. */
export function siglaConocida(cat: CatalogosCarga, sigla: string | null | undefined): string | null {
  return sigla && cat.siglas.has(sigla) ? sigla : null
}

/** El código de carrera si está en dim_carreras; si no, null. */
export function carreraConocida(cat: CatalogosCarga, codReg: string | null | undefined): string | null {
  return codReg && cat.carreras.has(codReg) ? codReg : null
}

/** Avisa en el log qué valores fuera de catálogo se guardaron vacíos. */
export function avisarFueraDeCatalogo(origen: string, filas: { idSialRol: string; sigla: string | null; codReg: string | null }[], cat: CatalogosCarga): void {
  const siglas = new Map<string, string[]>()
  const carreras = new Map<string, string[]>()
  for (const f of filas) {
    if (f.sigla && !cat.siglas.has(f.sigla)) siglas.set(f.sigla, [...(siglas.get(f.sigla) ?? []), f.idSialRol])
    if (f.codReg && !cat.carreras.has(f.codReg)) carreras.set(f.codReg, [...(carreras.get(f.codReg) ?? []), f.idSialRol])
  }
  if (siglas.size) console.warn(`[${origen}] siglas fuera de dim_efectores (se guardan sin efector): ${[...siglas].map(([s, ids]) => `${s} (${ids.slice(0, 5).join(', ')})`).join('; ')}`)
  if (carreras.size) console.warn(`[${origen}] COD_REG fuera de dim_carreras (se guardan sin carrera): ${[...carreras].map(([c, ids]) => `${c} (${ids.slice(0, 5).join(', ')})`).join('; ')}`)
}
