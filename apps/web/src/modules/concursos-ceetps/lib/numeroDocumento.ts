// Números de documento de los concursos CEETPS (disposiciones y resoluciones), como en el sistema anterior:
//   DI-AAAA-NNNNNN-GCABA-ORGANISMO   (disposición)
//   RESOL-AAAA-NNNNNN-GCABA-ORGANISMO (resolución)
//   RESFC-AAAA-NNNNNN-MHFGC           (convalidación; organismo fijo)
// El número va como lo da GDE (hasta 6 dígitos, sin rellenar con ceros: así están los datos cargados).

export const TIPOS_DOC = ['DI', 'RESOL', 'RESFC'] as const
export type TipoDoc = (typeof TIPOS_DOC)[number]
export const ORGANISMO_RESFC = 'MHFGC'

export interface PartesDoc {
  tipo: TipoDoc
  anio: string
  numero: string
  organismo: string
}

/** Texto del documento, o null si falta o sobra algún dato. */
export function armarNumeroDoc(p: PartesDoc): string | null {
  const org = p.tipo === 'RESFC' ? ORGANISMO_RESFC : p.organismo.trim().toUpperCase()
  if (!/^\d{4}$/.test(p.anio) || !/^\d{1,6}$/.test(p.numero) || !/^[A-Z0-9]+$/.test(org)) return null
  return p.tipo === 'RESFC' ? `RESFC-${p.anio}-${p.numero}-${org}` : `${p.tipo}-${p.anio}-${p.numero}-GCABA-${org}`
}

/** Partes de un número guardado; null si no tiene el formato (valores viejos cargados a mano). */
export function parsearNumeroDoc(texto: string | null | undefined): PartesDoc | null {
  const m = /^(DI|RESOL|RESFC)-(\d{4})-(\d{1,6})-(?:GCABA-)?([A-Z0-9]+)$/.exec((texto ?? '').trim().toUpperCase())
  if (!m) return null
  return { tipo: m[1] as TipoDoc, anio: m[2], numero: m[3], organismo: m[4] }
}

/**
 * Partes a mostrar cuando el padre devuelve el valor. Vacío (borrado o incompleto): se conserva lo que se está
 * escribiendo. RESFC: el organismo guardado es el fijo MHFGC, no se copia sobre el elegido (si se vuelve a DI o
 * RESOL se usa el de antes).
 */
export function partesTrasEco(ant: PartesDoc, value: string, organismoPorDefecto: string): PartesDoc {
  const p = parsearNumeroDoc(value)
  if (!p) return { ...ant, organismo: ant.organismo || organismoPorDefecto }
  return p.tipo === 'RESFC' ? { ...p, organismo: ant.organismo || organismoPorDefecto } : p
}
