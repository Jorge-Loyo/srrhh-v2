// Lógica pura común a las etapas 2 a 5 del wizard CPH sobre dim_* (permisos, bloqueos y completitud).
import type { Usuario } from '@srrhh/types'
import { can } from '@/shared/lib/can'
import { ETAPA_TAB_SLUG } from '@/modules/concursos-cph/lib/etapasVisibles'
import type { ConcursoDimDetalle } from './etapa1'

export type EtapaEditable = 2 | 3 | 4 | 5

// Etapa del wizard → id de etapa del wizard viejo (clave de ETAPA_TAB_SLUG).
const ETAPA_ID: Record<EtapaEditable, string> = { 2: 'autorizacion', 3: 'inscripcion', 4: 'ifacs_insal', 5: 'designacion' }

/** Permiso `concursos-cph/editar` + la pestaña (`tab:<slug>`) de la etapa. Sin ambos la etapa es de solo lectura. */
export function puedeEditarEtapa(user: Usuario | null | undefined, etapa: EtapaEditable): boolean {
  const slug = ETAPA_TAB_SLUG[ETAPA_ID[etapa]]
  return can(user, 'concursos-cph', 'editar') && !!slug && can(user, 'concursos-cph', `tab:${slug}`)
}

/** Solo quien ve la etapa 2 puede operar el salto por orden de mérito (igual que PERMISO_ETAPA_2 de la API). */
export function puedeOperarOm(user: Usuario | null | undefined): boolean {
  return can(user, 'concursos-cph', `tab:${ETAPA_TAB_SLUG.autorizacion}`)
}

/** Cargo nuevo cuya apertura SGRASV todavía no autorizó (sin expediente de creación). */
export function nuevoCargoSinAutorizar(c: Pick<ConcursoDimDetalle, 'motivoOrigen' | 'eeCreacion'>): boolean {
  return c.motivoOrigen === 'nuevo_cargo' && !c.eeCreacion
}

export function esSuspendido(c: Pick<ConcursoDimDetalle, 'estado' | 'cph'>): boolean {
  return c.estado === 'suspendido' || c.cph?.suspendido === true
}

/** ¿La etapa no admite edición por el estado del concurso (no por permisos)? Devuelve el motivo o null. */
export function etapaBloqueada(c: ConcursoDimDetalle, opts: { permitirFinalizado?: boolean } = {}): string | null {
  if (c.division?.esHermano) {
    const principal = c.division.principal
    return `Jurado, inscriptos y orden de mérito se gestionan desde el concurso principal${principal ? ` ${principal.codigoCargo ?? principal.id}` : ''}.`
  }
  if (c.estado === 'finalizado' && !opts.permitirFinalizado) return 'El concurso está finalizado.'
  if (esSuspendido(c)) return 'El concurso está suspendido.'
  if (nuevoCargoSinAutorizar(c)) return 'El concurso necesita la autorización de SGRASV para avanzar a la Etapa 2.'
  return null
}

/** Motivo por el que la etapa se muestra en solo lectura, o null si es editable. */
export function motivoSoloLecturaEtapa(user: Usuario | null | undefined, c: ConcursoDimDetalle, etapa: EtapaEditable): string | null {
  if (!puedeEditarEtapa(user, etapa)) return 'No tenés permiso para editar esta etapa.'
  // En la etapa 5 el concurso pasa a finalizado al cargar la resolución, y todavía falta el alta SIAL: no se bloquea.
  return etapaBloqueada(c, { permitirFinalizado: etapa === 5 })
}

type CphCompleto = Record<string, unknown> | null | undefined

/** Etapa 2 completa = fecha de autorización + jurado confirmado + disposición + tipo de gestión. */
export function etapa2Completa(cph: CphCompleto, juradoConfirmado: boolean): boolean {
  return !!cph && !!cph.fechaAutorizacion && juradoConfirmado && !!cph.disposicion && !!cph.tipoGestion
}

/** Con salto por orden de mérito las etapas 2 y 3 quedan resueltas. */
export function conSaltoOm(cph: CphCompleto): boolean {
  return !!cph && !!cph.saltoOmAt
}

// ── Tipos de la API de etapa 2 ───────────────────────────────────────────────
export interface MiembroJurado {
  id: string
  rol: 'titular' | 'suplente'
  orden: number
  apellidoNombre: string
  cuil: string
  hospitalNombre: string | null
  puesto: string | null
  reparticion: string | null
  especialidad: string | null
  ambito: string
  reglaAplicada: number | null
  cumpleEspecialidad: boolean
  esConduccion: boolean
  antiguedadAnios: number | null
}

export interface SorteoJuradoDim {
  id: string
  fechaSorteo: string
  confirmado: boolean
  ambito: string
  observaciones: string | null
  criterios: {
    totalCandidatos?: number
    candidatosMismoHospital?: number
    reglaUsada?: number
    candidatosPorRegla?: Record<string, number>
    escalafonId?: string
    especialidadConcurso?: string | null
  }
  miembros: MiembroJurado[]
}

export interface JuradoVigenteDim extends SorteoJuradoDim {
  vigente: boolean
  fechaVencimiento: string
  concursoId: string
  concurso: { concursoId: string; especialidadSolicitada: string | null; concurso: { codigoCargo: string | null; efector: string; efectorRel: { nombre: string | null }; especialidad: { nombre: string } | null } }
}

export interface OrdenMeritoIntegranteDim {
  id: string
  posicion: number
  apellidoNombre: string
  designado: boolean
  anulado: boolean
}
export interface OrdenMeritoVigenteDim {
  id: string
  concursoId: string
  especialidad: string
  puesto: string | null
  fechaPublicacion: string
  fechaVencimiento: string
  fechaProrroga: string | null
  disponibles: number
  integrantes: OrdenMeritoIntegranteDim[]
  concurso: { concurso: { codigoCargo: string | null; efector: string; efectorRel: { nombre: string | null } } }
}

export interface BodyGenerarSorteo {
  cantTitulares: number
  cantSuplentes: number
  antiguedadMinimaAnios: number
  especialidadesAdicionales?: string[]
  expedienteEspecialidades?: string
  semilla?: string
  observaciones?: string
}

export interface OmDisponibleIntegrante { id: string; posicion: number; apellidoNombre: string; cuil: string }
export interface OmDisponible {
  id: string
  concursoOrigen: { id: string; codigo: string | null; tipoGestion: string | null; hospital: { sigla: string | null; nombre: string | null } }
  especialidad: string
  puesto: string | null
  expediente: string | null
  fechaPublicacion: string
  vigenteHasta: string
  advertencias: string[]
  integrantes: OmDisponibleIntegrante[]
}
export type MotivoNoHabilitadoOm =
  | 'solo_nuevo_cargo' | 'sin_tipo_gestion' | 'concurso_finalizado' | 'concurso_suspendido'
  | 'etapa_avanzada' | 'ya_resuelto' | 'sin_especialidad'
export interface OmDisponiblesRespuesta {
  habilitado: boolean
  motivoNoHabilitado: MotivoNoHabilitadoOm | null
  tipoGestionDestino: string | null
  ordenes: OmDisponible[]
}

const TEXTOS_NO_HABILITADO: Record<MotivoNoHabilitadoOm, string> = {
  sin_tipo_gestion: 'Guardá el tipo de gestión para ver las órdenes de mérito disponibles',
  solo_nuevo_cargo: 'Las órdenes de mérito solo se ofrecen en concursos de cargo nuevo',
  concurso_finalizado: 'El concurso ya está finalizado',
  concurso_suspendido: 'El concurso está suspendido',
  etapa_avanzada: 'El concurso ya avanzó más allá de la Etapa 2',
  ya_resuelto: 'El concurso ya tiene una designación o un salto por orden de mérito',
  sin_especialidad: 'El concurso no tiene especialidad definida para buscar órdenes de mérito',
}
export function textoNoHabilitado(motivo: MotivoNoHabilitadoOm | null | undefined): string {
  return (motivo && TEXTOS_NO_HABILITADO[motivo]) || 'No se pueden ofrecer órdenes de mérito para este concurso'
}

export function fechaCorta(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—'
}

/** "CÓDIGO · especialidad · puesto · vigente hasta dd/mm/aaaa". */
export function etiquetaOm(o: OmDisponible): string {
  return [o.concursoOrigen.codigo ?? 'OM', o.especialidad, o.puesto, `vigente hasta ${fechaCorta(o.vigenteHasta)}`]
    .filter((p): p is string => !!p)
    .join(' · ')
}

const normEsp = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\([^)]*\)/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Jurados vigentes que se pueden reutilizar: misma especialidad, otro concurso y, si es descentralizado, mismo efector. */
export function juradosCompatibles(
  jurados: JuradoVigenteDim[],
  o: { concursoId: string; tipoGestion: string | null; especialidad: string | null; efector: string },
): JuradoVigenteDim[] {
  if (!o.tipoGestion) return []
  return jurados.filter((j) => {
    if (!j.vigente || j.concursoId === o.concursoId) return false
    if (normEsp(j.criterios?.especialidadConcurso) !== normEsp(o.especialidad)) return false
    return o.tipoGestion === 'centralizado' || j.concurso?.concurso?.efector === o.efector
  })
}
// ── Etapa 3 (inscripción, examen y orden de mérito) ──────────────────────────
export interface InscriptoDim {
  id: string
  apellido: string
  nombre: string
  dni: string | null
  cuil: string | null
  email: string | null
  presentoExamen: boolean
  nota: number | null
  ordenMerito: number | null
}
export interface ResultadoImportarInscriptos { creados: number; ignorados: number; total: number }
/** La etapa 3 se habilita con la etapa 2 completa o con un salto por orden de mérito. */
export function etapa3Habilitada(cph: CphCompleto, juradoConfirmado: boolean): boolean {
  return etapa2Completa(cph, juradoConfirmado) || conSaltoOm(cph)
}
/**
 * Orden de mérito a partir de la nota: la más alta es la posición 1; el empate se desempata por apellido y nombre,
 * así que las posiciones quedan consecutivas y únicas. Solo entran los presentados con nota; el resto queda en null.
 */
export function calcularOrdenMerito(
  inscriptos: Pick<InscriptoDim, 'id' | 'apellido' | 'nombre' | 'presentoExamen' | 'nota'>[],
): Map<string, number | null> {
  const ranking = new Map<string, number | null>()
  inscriptos
    .filter((i) => i.presentoExamen && i.nota != null)
    .sort((a, b) => (b.nota as number) - (a.nota as number) || a.apellido.localeCompare(b.apellido) || a.nombre.localeCompare(b.nombre))
    .forEach((i, idx) => ranking.set(i.id, idx + 1))
  inscriptos.forEach((i) => {
    if (!ranking.has(i.id)) ranking.set(i.id, null)
  })
  return ranking
}
// ── Etapa 4 (IFACS / INSAL) ──────────────────────────────────────────────────
/** La etapa 4 se habilita con orden de mérito (presentados con posición) o con salto por orden de mérito. */
export function etapa4Habilitada(cph: CphCompleto, inscriptos: Pick<InscriptoDim, 'presentoExamen' | 'ordenMerito'>[]): boolean {
  return conSaltoOm(cph) || !!cph?.ordenMeritoConfirmado || inscriptos.some((i) => i.presentoExamen && i.ordenMerito != null)
}
/** Candidatos a proponer para el INSAL: presentados con posición que no rechazaron el cargo, de 1º en adelante. */
export function candidatosPropuestos<T extends Pick<InscriptoDim, 'id' | 'presentoExamen' | 'ordenMerito'>>(inscriptos: T[], insalRechazados: string[] | null | undefined): T[] {
  const rechazados = insalRechazados ?? []
  return inscriptos
    .filter((i) => i.presentoExamen && i.ordenMerito != null && !rechazados.includes(i.id))
    .sort((a, b) => (a.ordenMerito as number) - (b.ordenMerito as number))
}
/** La etapa 5 se habilita con la fecha de IFACS cargada (etapa 4). */
export function etapa5Habilitada(cph: CphCompleto): boolean {
  return !!cph && !!cph.fechaIfacs
}
/** Problemas de las posiciones del orden de mérito: repetidas o presentados sin posición. */
export function faltantesOrdenMerito(inscriptos: Pick<InscriptoDim, 'presentoExamen' | 'ordenMerito'>[]): { hayRepetidas: boolean; presentadosSinPos: number } {
  const posiciones = inscriptos.filter((i) => i.ordenMerito != null).map((i) => i.ordenMerito as number)
  return {
    hayRepetidas: new Set(posiciones).size !== posiciones.length,
    presentadosSinPos: inscriptos.filter((i) => i.presentoExamen && i.ordenMerito == null).length,
  }
}
