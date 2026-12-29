// Resolución de tipo de cargo y especialidad (port de resolver_tipo_cargo_id / resolver_especialidad_id
// de scripts/cargar_concursos_excel.py). Puro: recibe los catálogos ya cargados.
import { normClave } from './actualizadores/normalizar.js'

export const ESCALAFON_CR: Record<string, string> = { POF: '37', POU: '37', CAPE: '87', CEETPS: '85', CAP: '83' }

/** Correcciones del literal de puesto del Excel hacia el nombre en dim_tipos_cargos. */
export const LIT_MAP: Record<string, string> = {
  'enfermeria': 'enfermero profesional',
  'enfermero': 'enfermero profesional',
  'enfermero/a': 'enfermero profesional',
  'jefatura seccion ca': 'jefe seccion (06)',
  'jefatura div ca': 'jefe division (04)',
  'jefatura dept ca': 'jefe departamento (02)',
  'jefatura unid ca': 'jefe unidad (05)',
  'jefatura seccion': 'jefe seccion (06)',
  'jefatura div': 'jefe division (04)',
  'jefatura dept': 'jefe departamento (02)',
  'jefatura unid': 'jefe unidad (05)',
  'jefatura sdhos': 'sub-director (03)',
  // 'técnico de la salud' / 'técnico' ya no se llevan a 'técnico en radiología': era un puesto equivocado para todo técnico
  // sin puesto claro (14 concursos de hemoterapia, 8 de instrumentación...). 'tecnico de la salud' existe en el catálogo.
  'chofer de ambulancias': 'chofer de ambulancia',
}

/** Hojas del archivo CEETPS → carrera: enfermería 87, técnicos 85, servicios 83. */
export function codigoRegistroCeetpsDeHoja(hoja: string | null | undefined): string {
  const h = (hoja ?? '').toUpperCase()
  if (h.includes('TECNIC')) return '85'
  if (h.includes('SERVICIO')) return '83'
  return '87'
}
/** Código de registro por defecto (dim_concurso.codigo_registro) según el origen del archivo y, en CEETPS, la hoja. */
export function codigoRegistroDe(origen: 'cph' | 'ceetps', escalafon: string | null, hoja?: string | null): string {
  if (origen === 'ceetps') return codigoRegistroCeetpsDeHoja(hoja)
  return ESCALAFON_CR[(escalafon ?? '').toUpperCase()] ?? '37'
}

export interface CatalogosCargo {
  resolverTipoCargoId(cr: string, nombre: unknown): number | null
  resolverEspecialidadId(tipoCargoId: number | null, nombre: unknown): number | null
}

export function crearCatalogos(
  tipos: Array<{ id: number; codigoRegistro: string; nombre: string }>,
  especialidades: Array<{ id: number; tipoCargoid: number; nombre: string }>,
): CatalogosCargo {
  const porCr = new Map<string, number>()
  const porNombre = new Map<string, number>()
  for (const t of tipos) {
    const n = normClave(t.nombre)
    if (!n) continue
    porCr.set(`${t.codigoRegistro}|${n}`, t.id)
    if (!porNombre.has(n)) porNombre.set(n, t.id)
  }
  const espPorTipo = new Map<string, number>()
  const espPorNombre = new Map<string, number>()
  for (const e of especialidades) {
    const n = normClave(e.nombre)
    if (!n) continue
    espPorTipo.set(`${e.tipoCargoid}|${n}`, e.id)
    if (!espPorNombre.has(n)) espPorNombre.set(n, e.id)
  }
  return {
    resolverTipoCargoId(cr, nombre) {
      const n1 = normClave(nombre)
      if (!n1 || !cr) return null
      // "Tec. en Laboratorio" → "tecnico en laboratorio"; "Lic. en ..." → "licenciado en ..."
      const n0 = n1.replace(/^tec\.? +/, 'tecnico ').replace(/^lic\.? +/, 'licenciado ').replace(/\s+/g, ' ')
      const n = LIT_MAP[n0] ?? n0
      return porCr.get(`${cr}|${n}`) ?? porNombre.get(n) ?? null
    },
    resolverEspecialidadId(tipoCargoId, nombre) {
      const n = normClave(nombre)
      if (!n || !tipoCargoId) return null
      return espPorTipo.get(`${tipoCargoId}|${n}`) ?? espPorNombre.get(n) ?? null
    },
  }
}
