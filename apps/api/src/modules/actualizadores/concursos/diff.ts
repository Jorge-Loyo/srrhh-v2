// Diff y clasificación puros de filas del Excel contra concursos de la BD.
import { parseFecha, sonIguales } from '../../../dominio/actualizadores/normalizar.js'
import { esCodigoReemplazo } from '../../../shared/codigoReemplazo.js'
import type {
  CambioCampo, CategoriaItem, ConcursoExistente, FilaConcursoNormalizada, ResultadoMatch,
} from '../../../dominio/actualizadores/tipos.js'

interface CampoEtapa1 {
  campo: string
  fila: keyof FilaConcursoNormalizada
  existente: keyof ConcursoExistente
}

/** Lista blanca: únicos campos que el actualizador puede pisar (etapa 1). */
export const CAMPOS_ETAPA1: CampoEtapa1[] = [
  { campo: 'motivo_origen', fila: 'motivoOrigen', existente: 'motivoOrigen' },
  { campo: 'ee_baja', fila: 'eeBaja', existente: 'eeBaja' },
  { campo: 'id_sial_rol_baja', fila: 'idSialRolBaja', existente: 'idSialRolBaja' },
  { campo: 'ee_concurso', fila: 'eeConcurso', existente: 'eeConcurso' },
  { campo: 'fecha_baja', fila: 'fechaBaja', existente: 'fechaBaja' },
  { campo: 'estado', fila: 'estado', existente: 'estado' },
  { campo: 'sub_estado', fila: 'subEstado', existente: 'subEstado' },
  { campo: 'tipo_cargo_id', fila: 'tipoCargoId', existente: 'tipoCargoId' },
  { campo: 'especialidad_id', fila: 'especialidadId', existente: 'especialidadId' },
  { campo: 'etapa', fila: 'etapa', existente: 'etapa' },
  { campo: 'cambio_especialidad', fila: 'cambioEspecialidad', existente: 'cambioEspecialidad' },
  { campo: 'puesto_solicitado', fila: 'puestoSolicitado', existente: 'puestoSolicitado' },
  { campo: 'especialidad_solicitada', fila: 'especialidadSolicitada', existente: 'especialidadSolicitada' },
  { campo: 'codigo_cargo_mapeo', fila: 'codigoCargoMapeo', existente: 'codigoCargoMapeo' },
]

const vacio = (v: unknown): boolean => v === null || v === undefined || v === ''

/** Motivos que solo crea el sistema (Documentos de inicio / retenciones); el Excel usa baja, retención o ampliación. */
const MOTIVOS_DEL_SISTEMA = new Set(['alta_por_baja', 'retencion_de_cargo'])
const ESTADOS_INICIALES = new Set(['borrador', 'no_iniciado'])

/** ¿El concurso se creó en el sistema? Entonces lo que se cargó en la app manda sobre el Excel. */
export function creadoEnSistema(e: Pick<ConcursoExistente, 'motivoOrigen' | 'estado'>): boolean {
  return MOTIVOS_DEL_SISTEMA.has(e.motivoOrigen ?? '') || e.estado === 'borrador'
}

/** Sub-estados CPH con orden ("a-caratulado" … "o-alta sial"); p- (suspendido) y q- (desierto) no entran en el orden. */
function ordenSubEstado(v: unknown): number | null {
  const m = /^([a-o])-/.exec(String(v ?? '').trim().toLowerCase())
  return m ? m[1].charCodeAt(0) : null
}
export function subEstadoRetrocede(anterior: unknown, nuevo: unknown): boolean {
  const a = ordenSubEstado(anterior)
  const n = ordenSubEstado(nuevo)
  return a !== null && n !== null && n < a
}

/**
 * Cambios que el archivo aplicaría sobre un concurso existente.
 * Pisa solo si la celda trae valor; ignora diferencias de formato; nunca baja la etapa.
 */
export function calcularCambios(
  fila: FilaConcursoNormalizada,
  existente: ConcursoExistente,
  campos: CampoEtapa1[] = CAMPOS_ETAPA1,
): CambioCampo[] {
  const cambios: CambioCampo[] = []
  const delSistema = creadoEnSistema(existente)
  for (const { campo, fila: kf, existente: ke } of campos) {
    const nuevo = fila[kf]
    if (vacio(nuevo)) continue
    if (campo === 'motivo_origen' && fila.motivoInferido) continue
    const anterior = existente[ke]
    if (campo === 'etapa' && typeof anterior === 'number' && typeof nuevo === 'number' && nuevo <= anterior) continue
    // Un concurso finalizado no vuelve atrás (decisión de Jorge, 10/12/2026).
    if (campo === 'estado' && existente.estado === 'finalizado') continue
    // Un concurso en un cargo de reemplazo (R-) ya está donde corresponde: el mapeo del Excel apunta al cargo
    // del titular que retuvo y no se copia.
    if (campo === 'codigo_cargo_mapeo' && esCodigoReemplazo(existente.codigoCargo)) continue
    // El sub-estado CPH (a- ... o-) nunca retrocede, igual que la etapa.
    if (campo === 'sub_estado' && subEstadoRetrocede(anterior, nuevo)) continue
    if (delSistema && !vacio(anterior)) {
      // Concurso creado en el sistema: el Excel solo completa campos vacíos. Excepción: el estado puede
      // avanzar desde borrador / no iniciado cuando el Excel ya lo trae en curso.
      const avanzaEstado = campo === 'estado' && ESTADOS_INICIALES.has(String(anterior)) && nuevo !== 'no_iniciado'
      if (!avanzaEstado) continue
    }
    if (sonIguales(campo, anterior, nuevo)) continue
    cambios.push({ campo, anterior: vacio(anterior) ? null : anterior, nuevo })
  }
  return cambios
}

// ─── Validación de la baja (solo altas nuevas con origen 'baja') ───────────────

export type ResultadoValidarBaja =
  | 'ok'
  | 'baja anterior a 2024, fuera del archivo de bajas'
  | 'baja aún no registrada en SIAL'
  | 'sin CARGO BAJA'

export interface BajaPuesto {
  puestoHasta: Date | null
}

/** La baja es válida solo si dim_puestos tiene puesto_hasta para ese id_sial_rol. */
export function validarBaja(
  idSialRolBaja: string | null,
  bajasPorIdSialRol: Map<string, BajaPuesto>,
  fechaBaja: Date | null,
): ResultadoValidarBaja {
  if (!idSialRolBaja) return 'sin CARGO BAJA'
  if (bajasPorIdSialRol.get(idSialRolBaja)?.puestoHasta) return 'ok'
  const f = fechaBaja ? parseFecha(fechaBaja) : null
  if (f && f.getUTCFullYear() < 2024) return 'baja anterior a 2024, fuera del archivo de bajas'
  return 'baja aún no registrada en SIAL'
}

// ─── Clasificación ────────────────────────────────────────────────────────────

export interface ContextoClasificacion {
  /** Siglas de dim_efectores (en mayúsculas). */
  efectores: Set<string>
  bajasPorIdSialRol: Map<string, BajaPuesto>
}

export interface Clasificacion {
  categoria: Exclude<CategoriaItem, 'solo_sistema'>
  motivo: string | null
  cambios: CambioCampo[]
}

export function clasificarFila(
  fila: FilaConcursoNormalizada,
  match: ResultadoMatch,
  existente: ConcursoExistente | null,
  ctx: ContextoClasificacion,
): Clasificacion {
  const sin = (categoria: Clasificacion['categoria'], motivo: string | null): Clasificacion => ({ categoria, motivo, cambios: [] })

  if (match.estado === 'ambiguo') return sin('ambiguo', match.motivo ?? 'ambiguo')

  if (match.estado === 'existente') {
    if (!existente) return sin('ambiguo', 'concurso de la base no encontrado')
    const cambios = calcularCambios(fila, existente)
    return { categoria: cambios.length ? 'modificado' : 'sin_cambios', motivo: null, cambios }
  }

  // Alta nueva (decisión B: solo abiertos; la baja se valida solo para origen 'baja').
  if (fila.origenDesconocido) return sin('no_actualizado', `origen desconocido${fila.origenCrudo ? ` (${fila.origenCrudo})` : ''}`)
  if (fila.noProspera) return sin('no_actualizado', 'no prospera, no cargado')
  if (fila.sinEstado) return sin('no_actualizado', 'sin estado de concurso')
  if (fila.estado === 'finalizado') return sin('no_actualizado', 'finalizado no cargado')
  if (!fila.sigla || !ctx.efectores.has(fila.sigla.toUpperCase())) {
    return sin('no_actualizado', `efector inexistente${fila.sigla ? ` (${fila.sigla})` : ''}`)
  }
  if (fila.motivoOrigen === 'baja') {
    const v = validarBaja(fila.idSialRolBaja, ctx.bajasPorIdSialRol, fila.fechaBaja)
    if (v !== 'ok') return sin('no_actualizado', v)
  }
  return sin('nuevo', null)
}

/** Concursos de la BD (del tipo dado) que ninguna fila del archivo resolvió. Informativo. */
export function soloSistema(
  existentes: ConcursoExistente[],
  matches: ResultadoMatch[],
  tipo: 'cph' | 'ceetps',
): ConcursoExistente[] {
  const vistos = new Set(matches.map((m) => m.concursoId).filter((x): x is string => x !== null))
  return existentes.filter((c) => c.tipo === tipo && !vistos.has(c.id))
}
