// Reglas puras de la etapa 1 del wizard de concursos dim_* (sin base ni Prisma).
import { esCargoNoConcursable } from '../../shared/jefaturaBase.js'
import { prefijoDeCodigo, prefijosPermitidos } from '../../shared/transformacionCargo.pure.js'
import { dimEtapaDeSubEstado } from '../dim-concursos-cph/dim-concursosCph.calc.js'

export type TipoConcursoDim = 'cph' | 'ceetps'
export type NivelAutorizacion = 'ninguna' | 'sgrasv' | 'sgrasv_director'

/** Sigla canónica para comparar efectores: mayúsculas, sin espacios ni caracteres invisibles. */
export function normalizarSigla(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFKC')
    .replace(/[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060\ufeff]/g, '')
    .toUpperCase()
}

const SUB_ESTADOS_CEETPS_ETAPA: Record<2 | 3 | 4 | 5, string[]> = {
  2: ['a-autzn', 'b-dispo llamado'],
  3: ['b2-inscripcion ex', 'c-examen publicado', 'd-orden de merito'],
  4: ['e-ifacs', 'f-insal'],
  5: ['g-expediente desig', 'h-dispo designacion', 'i-designado', 'j-alta sial'],
}

/** Etapa (1..5) de un concurso según su sub-estado. `q-desierto` y `k-desierto` vuelven a la etapa 1. */
export function etapaDeSubEstado(tipo: TipoConcursoDim, subEstado: string | null): 1 | 2 | 3 | 4 | 5 {
  const s = (subEstado ?? '').trim().toLowerCase()
  if (tipo === 'cph') return dimEtapaDeSubEstado(s)
  const n = /^(\d+)\s*-/.exec(s)
  if (n) {
    const num = Number(n[1])
    if (num <= 1) return 1
    if (num <= 3) return 2
    if (num <= 5) return 4
    return 5
  }
  for (const e of [2, 3, 4, 5] as const) if (SUB_ESTADOS_CEETPS_ETAPA[e].includes(s)) return e
  return 1
}

/** El concurso está en la etapa 1 si su sub-estado lo dice y la etapa fijada por el Actualizador no pasó de 1. */
export function estaEnEtapa1(tipo: TipoConcursoDim, subEstado: string | null, etapa: number | null): boolean {
  if (etapa != null && etapa > 1) return false
  return etapaDeSubEstado(tipo, subEstado) === 1
}

export interface EstadoEtapa1 {
  eeConcurso: string | null
  ifAutorizacion: string | null
  efector: string
  codigoRegistro: string
  tipoCargoId: number | null
  especialidadId: number | null
}

/** Único prefijo de la división (diseño 8.3). */
export const PREFIJO_DIVISION = 'ENF-ATP'
export interface PropuestaEtapa1 {
  eeConcurso: string
  ifAutorizacion?: string | null
  efector?: string
  codigoRegistro?: string
  tipoCargoId?: number | null
  especialidadId?: number | null
  motivoCambioEspecialidad?: string
  transformar?: { prefijo: string }
  /** División 1 → 2 (ENF- → dos ENF-ATP-): los dos expedientes de concurso; el primero es eeConcurso. */
  division?: { expedientes: [string, string] }
}

export interface CambioEtapa1 {
  campo: 'eeConcurso' | 'ifAutorizacion' | 'efector' | 'codigoRegistro' | 'tipoCargoId' | 'especialidadId' | 'transformacion' | 'division'
  de: string | number | null
  a: string | number | null
}

export interface EvaluacionEtapa1 {
  cambios: CambioEtapa1[]
  autorizacion: NivelAutorizacion
  requiereDirector: boolean
  /** Hay cambios que recién se aplican al aprobar (todo menos la primera carga del expediente y el IF). */
  hayCambiosAutorizables: boolean
  transformacion: { cargoOrigen: string; prefijoOrigen: string; prefijoNuevo: string | null } | null
  efectorNuevo: string
}

export interface ContextoEvaluacion {
  actual: EstadoEtapa1
  /** Puesto (nombre) de la propuesta, para calcular los prefijos permitidos. */
  literalPuestoPropuesto: string
  cargo: { codigoCargo: string } | null
  /** Efector canónico del cargo y del concurso (ya resueltos contra dim_efectores). */
  efectorActualCanonico: string
  efectorPropuestoCanonico: string
  /** Cadena de autorizaciones: aprobadas y pendientes registradas. */
  aprobadas: number
  pendientes: number
  enEtapa1: boolean
}

/**
 * Qué cambia, a quién hay que pedirle autorización y si hay que transformar el cargo.
 * Reglas (diseño 7.1 y 8.1): todo concurso necesita al menos a SGRASV para pasar a la etapa 2;
 * cambiar efector o carrera suma al Director (después de SGRASV); cambiar de carrera o de efector
 * siempre transforma el cargo; puesto o especialidad solo si el prefijo del cargo ya no es válido.
 */
export function evaluarEtapa1(p: PropuestaEtapa1, ctx: ContextoEvaluacion): EvaluacionEtapa1 {
  const a = ctx.actual
  const cambios: CambioEtapa1[] = []
  const ee = p.eeConcurso.trim()
  const eeCambia = (a.eeConcurso ?? '') !== ee
  const primeraCarga = !a.eeConcurso && !!ee
  if (eeCambia) cambios.push({ campo: 'eeConcurso', de: a.eeConcurso, a: ee })
  if (p.ifAutorizacion !== undefined && (a.ifAutorizacion ?? '') !== (p.ifAutorizacion ?? '').trim()) {
    cambios.push({ campo: 'ifAutorizacion', de: a.ifAutorizacion, a: p.ifAutorizacion })
  }
  const efectorCambia = normalizarSigla(ctx.efectorActualCanonico) !== normalizarSigla(ctx.efectorPropuestoCanonico)
  if (efectorCambia) cambios.push({ campo: 'efector', de: a.efector, a: ctx.efectorPropuestoCanonico })
  const carreraCambia = p.codigoRegistro !== undefined && p.codigoRegistro !== a.codigoRegistro
  if (carreraCambia) cambios.push({ campo: 'codigoRegistro', de: a.codigoRegistro, a: p.codigoRegistro! })
  const puestoCambia = p.tipoCargoId !== undefined && p.tipoCargoId !== a.tipoCargoId
  if (puestoCambia) cambios.push({ campo: 'tipoCargoId', de: a.tipoCargoId, a: p.tipoCargoId ?? null })
  const espCambia = p.especialidadId !== undefined && p.especialidadId !== a.especialidadId
  if (espCambia) cambios.push({ campo: 'especialidadId', de: a.especialidadId, a: p.especialidadId ?? null })

  // ── Transformación del cargo ────────────────────────────────────────────
  let transformacion: EvaluacionEtapa1['transformacion'] = null
  if (ctx.cargo) {
    const prefijoOrigen = prefijoDeCodigo(ctx.cargo.codigoCargo)
    const cr = p.codigoRegistro ?? a.codigoRegistro
    const permitidos = prefijosPermitidos({ cr, literalPuesto: ctx.literalPuestoPropuesto, prefijoOrigen })
    const prefijoOrigenValido = permitidos.includes(prefijoOrigen.replace(/^R-/, ''))
    const pedido = p.division ? PREFIJO_DIVISION : p.transformar?.prefijo
    const prefijoDistinto = !!pedido && pedido !== prefijoOrigen
    const hay =
      !!p.division || carreraCambia || efectorCambia || prefijoDistinto || ((puestoCambia || espCambia) && !prefijoOrigenValido)
    if (hay) {
      const prefijoNuevo = pedido ?? (prefijoOrigenValido && !carreraCambia ? prefijoOrigen : (permitidos[0] ?? null))
      transformacion = { cargoOrigen: ctx.cargo.codigoCargo, prefijoOrigen, prefijoNuevo }
      cambios.push({ campo: 'transformacion', de: prefijoOrigen, a: prefijoNuevo })
      if (p.division) cambios.push({ campo: 'division', de: null, a: p.division.expedientes.join(' / ') })
    }
  }

  const requiereDirector = efectorCambia || carreraCambia
  const hayCambiosAutorizables =
    (eeCambia && !primeraCarga) || efectorCambia || carreraCambia || puestoCambia || espCambia || !!transformacion
  const cadenaCompleta = ctx.aprobadas > 0 && ctx.pendientes === 0
  const sinNadaQueAutorizar = !hayCambiosAutorizables && !primeraCarga && (!ctx.enEtapa1 || cadenaCompleta)
  // Iniciar un concurso es tarea diaria del rol que lo carga: la etapa 1 no pide autorización
  // (ni SGRASV ni Director). Guardar la aplica y el concurso pasa a la etapa 2.
  void sinNadaQueAutorizar
  const autorizacion: NivelAutorizacion = 'ninguna'
  return { cambios, autorizacion, requiereDirector, hayCambiosAutorizables, transformacion, efectorNuevo: ctx.efectorPropuestoCanonico }
}

export interface BloqueoEtapa1 {
  codigo: string
  mensaje: string
}

export interface DatosBloqueo {
  estado: string
  subEstado: string | null
  codigoCargo: string | null
  cargoEnDim: { codigoCargo: string; estado: string | null } | null
  otroConcursoAbiertoId: string | null
  /** Hay transformación pedida. */
  hayTransformacion: boolean
  /** Se pidió dividir el cargo en 2 (ENF-ATP). */
  hayDivision?: boolean
  /** El concurso ya fue dividido (tiene hermanos) o es hermano de otro. */
  yaDividido?: boolean
  /** Los 2 expedientes ya los usa otro concurso. */
  expedienteRepetido?: string | null
  cambiaCarrera: boolean
  tieneDatosDeEtapas: boolean
  cargoOcupado: boolean
  suspendidoOFinalizado: boolean
}

/** Bloqueos que impiden guardar o aprobar la etapa 1. */
export function bloqueosEtapa1(d: DatosBloqueo): BloqueoEtapa1[] {
  const b: BloqueoEtapa1[] = []
  if (d.suspendidoOFinalizado) {
    b.push({ codigo: 'cerrado', mensaje: 'El concurso está finalizado o suspendido: solo lectura' })
  }
  if (esCargoNoConcursable(d.codigoCargo)) {
    b.push({ codigo: 'no_concursable', mensaje: `El cargo ${d.codigoCargo} no se concursa (jefaturas ENF-J/TEC-J/SGAII-J/EG-J y EG se designan)` })
  }
  if (d.cargoEnDim && d.cargoEnDim.estado !== 'Vigente' && d.cargoEnDim.estado !== 'En validación') {
    b.push({ codigo: 'cargo_no_vigente', mensaje: `El cargo ${d.cargoEnDim.codigoCargo} no está vigente: no puede tener concurso` })
  }
  if (d.otroConcursoAbiertoId) {
    b.push({ codigo: 'otro_concurso_abierto', mensaje: `El cargo ${d.codigoCargo} ya tiene el concurso abierto ${d.otroConcursoAbiertoId}` })
  }
  if (d.cambiaCarrera && d.tieneDatosDeEtapas) {
    b.push({ codigo: 'carrera_con_datos', mensaje: 'No se puede cambiar de carrera: el concurso ya tiene jurado, inscriptos, orden de mérito o desiertos' })
  }
  if (d.hayDivision) {
    if (!d.cargoEnDim) b.push({ codigo: 'division_sin_cargo', mensaje: 'El concurso no tiene un cargo en dim_cargos: no se puede dividir' })
    if (d.yaDividido) b.push({ codigo: 'ya_dividido', mensaje: 'El concurso ya fue dividido o es hermano de otro: no se vuelve a dividir' })
    if (d.expedienteRepetido) b.push({ codigo: 'expediente_repetido', mensaje: `El expediente ${d.expedienteRepetido} ya lo usa otro concurso` })
  }
  if (d.hayTransformacion && d.cargoOcupado) {
    b.push({ codigo: 'cargo_ocupado', mensaje: `El cargo ${d.codigoCargo} tiene ocupante: no se puede transformar` })
  }
  return b
}

/** Concurso al que se cuelgan jurado, inscriptos y orden de mérito: el principal si es hermano (diseño 8.3). */
export function concursoIdEfectivo(c: { id: string; concursoPrincipalId?: string | null }): string {
  return c.concursoPrincipalId ?? c.id
}
