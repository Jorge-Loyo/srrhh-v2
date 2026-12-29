import { createRequire } from 'node:module'
import { normClave } from '../../../dominio/actualizadores/normalizar.js'

const require = createRequire(import.meta.url)
export const XLSX = require('xlsx') as {
  read: (data: Buffer, opts: Record<string, unknown>) => {
    SheetNames: string[]
    Sheets: Record<string, unknown>
  }
  utils: {
    sheet_to_json: (ws: unknown, opts: Record<string, unknown>) => unknown[][]
  }
}

export type Celda = unknown

/** Clave de encabezado: sin acentos, minúsculas y sin espacios ni saltos de línea. */
export function claveEncabezado(h: unknown): string {
  return (normClave(h) ?? '').replace(/\s+/g, '')
}

export interface HojaLeida {
  /** Filas de datos (sin encabezado). */
  filas: Celda[][]
  /** Número de fila Excel (1-based) de la primera fila de datos. */
  primeraFilaDatos: number
  /** Índice de la primera columna con alguno de los encabezados, o -1. */
  col: (...nombres: string[]) => number
}

/**
 * Lee las hojas indicadas con el encabezado real en `filaEncabezado` (1-based).
 * Lanza Error en español si falta una hoja o una columna obligatoria.
 */
export function leerHoja(
  buffer: Buffer,
  hojas: string[],
  filaEncabezado: number,
  obligatorias: string[][],
): Map<string, HojaLeida> {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true, sheets: hojas, dense: true })
  const res = new Map<string, HojaLeida>()
  for (const nombre of hojas) {
    const ws = wb.Sheets[nombre]
    if (!ws) throw new Error(`El archivo no tiene la hoja "${nombre}"`)
    const filas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true })
    const enc = filas[filaEncabezado - 1] ?? []
    const idx = new Map<string, number>()
    enc.forEach((h, i) => {
      const k = claveEncabezado(h)
      if (k && !idx.has(k)) idx.set(k, i)
    })
    const col = (...nombres: string[]): number => {
      for (const n of nombres) {
        const i = idx.get(claveEncabezado(n))
        if (i !== undefined) return i
      }
      return -1
    }
    for (const alternativas of obligatorias) {
      if (col(...alternativas) < 0) {
        throw new Error(`Hoja "${nombre}": falta la columna "${alternativas[0]}"`)
      }
    }
    res.set(nombre, { filas: filas.slice(filaEncabezado), primeraFilaDatos: filaEncabezado + 1, col })
  }
  return res
}

export function celda(fila: Celda[], i: number): Celda {
  return i >= 0 ? (fila[i] ?? null) : null
}
