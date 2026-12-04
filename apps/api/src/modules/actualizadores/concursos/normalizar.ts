// Normalización pura de celdas de los Excel de concursos (CPH y CEETPS).
// No toca base de datos ni archivos.

const TOKENS_VACIOS = new Set(['', '-', '--', '---', '#n/a', '#ref!', '#value!', '#div/0!', '#name?', '#null!', '#num!'])

/** trim, colapsa espacios; '-', '--', '---', '#N/A', '#REF!' => null. */
export function normTexto(v: unknown): string | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (typeof v !== 'string') return null
  const s = v.replace(/\s+/g, ' ').trim()
  return TOKENS_VACIOS.has(s.toLowerCase()) ? null : s
}

/** Texto para comparar: sin acentos, minúsculas, espacios colapsados. */
export function normClave(v: unknown): string | null {
  const s = normTexto(v)
  if (s === null) return null
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Expediente a 'AAAA-número' (sin sufijo -GCABA-..., sin ceros ni espacios). */
export function normExpediente(v: unknown): string | null {
  const s = normTexto(v)
  if (s === null) return null
  const t = s.replace(/\s+/g, '').toUpperCase()
  // EX-2023-30796210--GCABA-HGAP, EE-2023-00123-..., 2023-123
  const m = /(?:^|[^0-9])(\d{4})-0*(\d+)/.exec(t)
  if (m) return `${m[1]}-${m[2]}`
  // EE/27628585/HGACA/2019
  const m2 = /^[A-Z]{2}\/0*(\d+)\/[^/]*\/(\d{4})$/.exec(t)
  if (m2) return `${m2[2]}-${m2[1]}`
  return t
}

/** CUIL como 11 dígitos, o null. */
export function normCuil(v: unknown): string | null {
  const s = normTexto(v)
  if (s === null) return null
  const d = s.replace(/\D/g, '')
  return d.length === 11 ? d : null
}

const MIN_ANIO = 1950
const MAX_ANIO = 2100

function aDiaUtc(ms: number): Date | null {
  if (!Number.isFinite(ms)) return null
  // Redondea al día más cercano para absorber el desfase de zona horaria de SheetJS.
  const d = new Date(Math.round(ms / 86400000) * 86400000)
  const y = d.getUTCFullYear()
  return y >= MIN_ANIO && y <= MAX_ANIO ? d : null
}

function fechaDesdePartes(y: number, m: number, d: number): Date | null {
  if (y < MIN_ANIO || y > MAX_ANIO || m < 1 || m > 12 || d < 1 || d > 31) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return dt
}

/**
 * Date de celda, serie Excel, 'd/m/aaaa [hh:mm:ss]' o 'aaaa-mm-dd'.
 * Devuelve una fecha a medianoche UTC. NUNCA usa new Date(string).
 */
export function parseFecha(v: unknown): Date | null {
  if (v === null || v === undefined) return null
  if (v instanceof Date) {
    const t = v.getTime()
    if (!Number.isFinite(t)) return null
    // Medianoche local o UTC: sumar 12 h antes de truncar al día evita corrimientos.
    return aDiaUtc(Math.floor((t + 12 * 3600000) / 86400000) * 86400000)
  }
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v < 1) return null
    // Serie Excel (base 1899-12-30).
    return aDiaUtc(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000)
  }
  const s = normTexto(v)
  if (s === null) return null
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(s)
  if (m) return fechaDesdePartes(Number(m[3]), Number(m[2]), Number(m[1]))
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(s)
  if (m) return fechaDesdePartes(Number(m[1]), Number(m[2]), Number(m[3]))
  return null
}

/** true/false para booleanos, SI/NO, 1/0, X; null si está vacío o no se entiende. */
export function parseBool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v === 1 ? true : v === 0 ? false : null
  const s = normClave(v)
  if (s === null) return null
  if (['si', 'true', 'verdadero', '1', 'x', 's'].includes(s)) return true
  if (['no', 'false', 'falso', '0', 'n'].includes(s)) return false
  return null
}

export type TipoCampo = 'texto' | 'expediente' | 'fecha' | 'numero' | 'bool'

/** Tipo de comparación de cada campo de dim_concurso / hijo que maneja el actualizador. */
export const TIPO_CAMPO: Record<string, TipoCampo> = {
  motivo_origen: 'texto',
  ee_baja: 'expediente',
  id_sial_rol_baja: 'texto',
  ee_concurso: 'expediente',
  fecha_baja: 'fecha',
  estado: 'texto',
  sub_estado: 'texto',
  tipo_cargo_id: 'numero',
  especialidad_id: 'numero',
  etapa: 'numero',
  cambio_especialidad: 'bool',
  puesto_solicitado: 'texto',
  especialidad_solicitada: 'texto',
  codigo_cargo_mapeo: 'texto',
}

function aIso(v: unknown): string | null {
  const d = parseFecha(v)
  return d ? d.toISOString().slice(0, 10) : null
}

/** Compara dos valores del campo ignorando diferencias solo de formato (decisión D). */
export function sonIguales(campo: string, a: unknown, b: unknown): boolean {
  switch (TIPO_CAMPO[campo] ?? 'texto') {
    case 'expediente':
      return normExpediente(a) === normExpediente(b)
    case 'fecha':
      return aIso(a) === aIso(b)
    case 'numero': {
      const na = a === null || a === undefined || a === '' ? null : Number(a)
      const nb = b === null || b === undefined || b === '' ? null : Number(b)
      return na === nb || (Number.isNaN(na) && Number.isNaN(nb))
    }
    case 'bool':
      return parseBool(a) === parseBool(b)
    default:
      return normClave(a) === normClave(b)
  }
}

// Tipificadores → etiquetas del concurso. Se descartan los valores que no son formales: vacíos, guiones,
// "No Hallado", números sueltos (CUIL, montos), fechas, encabezados repetidos y marcadores de planilla.
const TIPIFICADORES_INFORMALES = new Set([
  'no hallado', 'n/a', 'na', 'sin dato', 'sin datos', 'periodo', 'vacante', 'x', 'ok',
  'cuil baja', 'nombre baja', 'fecha baja', 'servicio', 'estado', 'sub estado',
])
export function tipificadorFormal(v: unknown): string | null {
  if (v instanceof Date) return null
  const s = normTexto(v)
  if (s === null) return null
  const k = normClave(s)!
  if (TIPIFICADORES_INFORMALES.has(k)) return null
  if (k.startsWith('tipificador')) return null
  if (/^[\d\s.,/-]+$/.test(s)) return null // CUIL, números, fechas escritas
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return null
  return s.length > 100 ? s.slice(0, 100).trim() : s
}
/** Tipificadores formales de una fila, sin repetidos (se comparan sin acentos ni mayúsculas). */
export function tipificadoresFormales(...valores: unknown[]): string[] {
  const out: string[] = []
  const vistos = new Set<string>()
  for (const v of valores) {
    const t = tipificadorFormal(v)
    if (!t) continue
    const k = normClave(t)!
    if (vistos.has(k)) continue
    vistos.add(k)
    out.push(t)
  }
  return out
}
