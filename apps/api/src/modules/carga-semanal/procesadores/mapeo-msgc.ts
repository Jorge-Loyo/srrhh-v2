import { normalizarTexto } from '@srrhh/utils'
import { prisma } from '../../../shared/prisma.js'

// M2/M3: el mapeo MSGC oficial (dim_mapeo_cargo, hoja NOMINAL) manda sobre cualquier
// otra numeración. Los procesadores de carga usan el código del mapeo cuando el
// id_sial_rol figura en él.

const LOTE = 1000

/**
 * Código de cargo del mapeo MSGC por id_sial_rol (solo los que figuran en él).
 * Si un id_sial_rol tiene más de un código distinto en el mapeo es ambiguo y se omite:
 * el procesador cae en su comportamiento previo.
 */
export async function codigosMapeoPorRol(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const ambiguos = new Set<string>()
  const unicos = [...new Set(ids.filter((i) => i))]
  for (let i = 0; i < unicos.length; i += LOTE) {
    const filas = await prisma.dimMapeoCargo.findMany({
      where: { idSialRol: { in: unicos.slice(i, i + LOTE) }, fuente: 'nominal' },
      select: { idSialRol: true, codigoCargo: true },
    })
    for (const f of filas) {
      if (!f.idSialRol) continue
      const previo = out.get(f.idSialRol)
      if (previo !== undefined && previo !== f.codigoCargo) ambiguos.add(f.idSialRol)
      else out.set(f.idSialRol, f.codigoCargo)
    }
  }
  for (const id of ambiguos) out.delete(id)
  return out
}

/**
 * D11: situación de revista normalizada ('activo' / 'retencion de cargo' / 'comision'):
 * minúsculas, sin acentos, sin guion bajo ni guion (se pasan a espacio simple).
 */
export function normalizarSituacionRevista(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const t = normalizarTexto(String(v))
  if (t === null) return null
  const s = t.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  return s === '' ? null : s
}
