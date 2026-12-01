// Parseo de fechas de archivos semanales (Excel). Nunca interpreta m/d/aaaa:
// las cadenas con barras son siempre d/m/aaaa [hh:mm[:ss]]. Devuelve fecha UTC a medianoche.
const RE_DMY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
const RE_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/

function utc(y: number, m: number, d: number): Date | null {
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null
}

export function parseFechaExcel(v: unknown): Date | null {
  if (v === null || v === undefined || v === '') return null
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v
  if (typeof v === 'number') {
    // Número de serie de Excel (días desde 1899-12-30)
    if (!isFinite(v) || v <= 0) return null
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000)
    return isNaN(dt.getTime()) ? null : dt
  }
  const s = String(v).trim()
  if (!s) return null
  const dmy = RE_DMY.exec(s)
  if (dmy) return utc(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]))
  const iso = RE_ISO.exec(s)
  if (iso) return utc(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  return null
}
