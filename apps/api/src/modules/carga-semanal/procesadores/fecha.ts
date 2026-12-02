// Fechas de los Excel de Carga Semanal (cargos_salud / bajas_salud).
// Llegan como TEXTO "DD/MM/AAAA H:MM:SS". `new Date(texto)` las lee como MM/DD:
// invierte día y mes cuando el día es <= 12 y devuelve fecha inválida (se perdía) cuando es > 12.
// Única función de fechas de los procesadores (B-19 + fix de Agustín unificados).
import { parseFechaExcel } from '../../../shared/parseFechaExcel.js'

const DMY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/
const ISO = /^\d{4}-\d{2}-\d{2}/

/** Año a partir del cual la fecha es el centinela "sin fin" del sistema de origen (01/01/4000). */
const ANIO_CENTINELA = 4000

export function parseFecha(v: unknown): Date | null {
  if (!v) return null
  // Número de serie de Excel (celda con formato fecha leída sin cellDates).
  if (typeof v === 'number') {
    const d = parseFechaExcel(v)
    return d && d.getUTCFullYear() >= ANIO_CENTINELA ? null : d
  }
  if (v instanceof Date) return isNaN(v.getTime()) || v.getUTCFullYear() >= ANIO_CENTINELA ? null : v
  const s = String(v).trim()
  if (!s) return null

  const m = DMY.exec(s)
  if (m) {
    const dia = Number(m[1])
    const mes = Number(m[2])
    const anio = Number(m[3])
    if (anio >= ANIO_CENTINELA) return null
    const d = new Date(Date.UTC(anio, mes - 1, dia))
    // Date.UTC "corrige" valores fuera de rango (31/02 → 03/03): esas fechas se rechazan.
    return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia ? d : null
  }

  // Solo se acepta además el formato ISO; cualquier otro es ambiguo.
  if (!ISO.test(s)) return null
  const d = new Date(s)
  return isNaN(d.getTime()) || d.getUTCFullYear() >= ANIO_CENTINELA ? null : d
}
