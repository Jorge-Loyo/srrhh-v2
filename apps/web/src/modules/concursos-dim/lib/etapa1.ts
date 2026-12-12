// Lógica pura de la etapa 1 del wizard de concursos sobre dim_* (sin React ni red).
export type TipoDim = 'cph' | 'ceetps'

export interface CatalogosEtapa1 {
  efectores: { sigla: string; nombre: string | null }[]
  carreras: { codigoRegistro: string; litCodReg: string; tipoConcurso: string }[]
  puestos: { id: number; nombre: string; codigoRegistro: string; prefijosPermitidos: string[] }[]
  especialidades: { id: number; nombre: string; tipoCargoid: number }[]
}

export interface PasoAutorizacion {
  id: string
  estado: 'pendiente' | 'aprobada' | 'rechazada'
  paso: 'sgrasv' | 'director'
  cambios: { campo: string; de: unknown; a: unknown }[]
  observaciones: string | null
  solicitadaPor: string | null
  resueltaPor: string | null
  createdAt: string
}

/** Respuesta de GET /api/v1/dim-concursos-{tipo}/:id (campos que usa la pantalla). */
export interface ConcursoDimDetalle {
  /** Lo resuelve la API: el rol del usuario es SGRASV o un rol hijo (Supervisión de Concursos). */
  puedeEditarEtapa1?: boolean
  id: string
  tipo: TipoDim
  estado: string
  etapa: number | null
  version: string
  motivoOrigen: string
  efector: string
  efectorRel: { sigla: string; nombre: string | null } | null
  codigoRegistro: string
  codigoCargo: string | null
  eeBaja: string | null
  eeCreacion: string | null
  eeConcurso: string | null
  observaciones: string | null
  etapa1: boolean
  etapaActual: number
  puesto: { id: number | null; nombre: string } | null
  especialidadConcurso: { id: number | null; nombre: string } | null
  carrera: { codigoRegistro: string; litCodReg: string; tipoConcurso: string | null } | null
  cargo: {
    codigoCargo: string; estado: string | null; subEstado: string | null; efector: string | null
    codigoRegistro: string | null; tipoCargo: string | null; especialidad: string | null; tieneOcupante: boolean
  } | null
  baja: {
    /** fuente: 'baja' = la persona del rol de la baja; 'ocupante' = el último ocupante del cargo (ampliación o sin rol). */
    persona: { cuil: string; apellidoNombre: string | null; fuente?: 'baja' | 'ocupante' } | null
    /** La baja todavía no figura en las bajas semanales: la etapa 1 no se puede guardar. */
    sinImpactarEnSemanales?: boolean
    /** id_sial_rol de la persona de la baja y el puesto de ese rol (literal del padrón). */
    idSialRol?: string | null
    puestoRol?: string | null
    tipoBaja: string | null; docRespaldatoria: string | null; partidaPresupuestaria: string | null
    cargaHoraria: number | null; fechaPaseParalelo: string | null; fechaBaja: string | null
  }
  documentoOrigen: string | null
  autorizacion: { pendiente: PasoAutorizacion | null; ultimaRechazada: PasoAutorizacion | null }
  historialAutorizaciones: PasoAutorizacion[]
  esNoConcursable: boolean
  otroConcursoAbierto: { id: string } | null
  /** División 1 → 2: jurado, inscriptos y orden de mérito son los del principal. */
  division?: {
    esHermano: boolean
    principal: { id: string; codigoCargo: string | null; eeConcurso: string | null } | null
    hermanos: { id: string; codigoCargo: string | null; eeConcurso: string | null }[]
  }
  cargoNoVigente: boolean
  cph: Record<string, unknown> | null
  ceetps: Record<string, unknown> | null
}

export interface FormEtapa1 {
  eeConcurso: string
  ifAutorizacion: string
  efector: string
  codigoRegistro: string
  tipoCargoId: number | null
  especialidadId: number | null
  motivoCambioEspecialidad: string
  transformar: boolean
  prefijo: string
  /** División 1 → 2 (ENF- → dos ENF-ATP-): el segundo expediente de concurso. */
  dividir: boolean
  expediente2: string
}

export interface BodyEtapa1 {
  version: string
  eeConcurso: string
  ifAutorizacion?: string | null
  efector?: string
  codigoRegistro?: string
  tipoCargoId?: number
  especialidadId?: number | null
  motivoCambioEspecialidad?: string
  transformar?: { prefijo: string }
  division?: { expedientes: [string, string] }
}

export interface EvaluacionEtapa1 {
  cambios: { campo: string; de: unknown; a: unknown }[]
  autorizacion: 'ninguna' | 'sgrasv' | 'sgrasv_director'
  transformacion: { cargoOrigen: string; prefijoOrigen: string; prefijoNuevo: string | null; cambiaTipoConcurso: boolean; division?: { prefijo: string; expedientes: string[] } | null } | null
  requiereMotivoCambioEspecialidad: boolean
  bloqueos: { codigo: string; mensaje: string }[]
  completaEtapa1: boolean
}

export function formInicial(c: ConcursoDimDetalle): FormEtapa1 {
  const hija = (c.tipo === 'cph' ? c.cph : c.ceetps) ?? {}
  return {
    eeConcurso: c.eeConcurso ?? '',
    ifAutorizacion: (hija['ifAutorizacion'] as string | null | undefined) ?? '',
    efector: c.efector,
    codigoRegistro: c.codigoRegistro,
    tipoCargoId: c.puesto?.id ?? null,
    especialidadId: c.especialidadConcurso?.id ?? null,
    motivoCambioEspecialidad: '',
    transformar: false,
    prefijo: '',
    dividir: false,
    expediente2: '',
  }
}

/** Puestos de una carrera (el CR 22 es duplicado del 37). */
export function puestosDeCarrera(cat: CatalogosEtapa1, codigoRegistro: string) {
  const cr = codigoRegistro === '22' ? '37' : codigoRegistro
  return cat.puestos.filter((p) => p.codigoRegistro === cr)
}

export function especialidadesDePuesto(cat: CatalogosEtapa1, tipoCargoId: number | null) {
  return tipoCargoId == null ? [] : cat.especialidades.filter((e) => e.tipoCargoid === tipoCargoId)
}

/** Cascada carrera -> puesto -> especialidad: al cambiar un nivel se vacían los de abajo si ya no valen. */
export function aplicarCambio(cat: CatalogosEtapa1, f: FormEtapa1, parche: Partial<FormEtapa1>): FormEtapa1 {
  const n = { ...f, ...parche }
  if (parche.codigoRegistro !== undefined && parche.codigoRegistro !== f.codigoRegistro) {
    if (!puestosDeCarrera(cat, n.codigoRegistro).some((p) => p.id === n.tipoCargoId)) n.tipoCargoId = null
    n.transformar = false
    n.prefijo = ''
    if (n.codigoRegistro !== '87') n.dividir = false
  }
  if (parche.tipoCargoId !== undefined && parche.tipoCargoId !== f.tipoCargoId) {
    if (!especialidadesDePuesto(cat, n.tipoCargoId).some((e) => e.id === n.especialidadId)) n.especialidadId = null
    n.prefijo = ''
  }
  return n
}

/** Obligatorios para guardar: expediente, efector, carrera, puesto y (si el puesto tiene) especialidad. */
export function erroresDeCompletitud(f: FormEtapa1, cat: CatalogosEtapa1): string[] {
  const e: string[] = []
  if (!f.eeConcurso.trim()) e.push('Cargá el expediente de concurso')
  if (!f.efector) e.push('Elegí el efector')
  if (!f.codigoRegistro) e.push('Elegí la carrera')
  if (f.tipoCargoId == null) e.push('Elegí el puesto')
  else if (especialidadesDePuesto(cat, f.tipoCargoId).length > 0 && f.especialidadId == null) e.push('Elegí la especialidad')
  if (f.transformar && !f.prefijo) e.push('Elegí el prefijo del cargo nuevo')
  if (f.dividir) {
    if (!f.expediente2.trim()) e.push('Cargá el segundo expediente de concurso')
    else if (f.expediente2.trim() === f.eeConcurso.trim()) e.push('Los dos expedientes de concurso deben ser distintos')
  }
  return e
}

/** Body mínimo: solo manda efector/carrera/puesto/especialidad cuando difieren de lo que ya tiene el concurso. */
export function armarBody(f: FormEtapa1, c: ConcursoDimDetalle): BodyEtapa1 {
  const inicial = formInicial(c)
  const b: BodyEtapa1 = { version: c.version, eeConcurso: f.eeConcurso.trim() }
  if (f.ifAutorizacion.trim() !== inicial.ifAutorizacion.trim()) b.ifAutorizacion = f.ifAutorizacion.trim() || null
  if (f.efector !== inicial.efector) b.efector = f.efector
  if (f.codigoRegistro !== inicial.codigoRegistro) b.codigoRegistro = f.codigoRegistro
  if (f.tipoCargoId != null && f.tipoCargoId !== inicial.tipoCargoId) b.tipoCargoId = f.tipoCargoId
  if (f.especialidadId !== inicial.especialidadId) b.especialidadId = f.especialidadId
  if (f.motivoCambioEspecialidad.trim()) b.motivoCambioEspecialidad = f.motivoCambioEspecialidad.trim()
  if (f.dividir) b.division = { expedientes: [b.eeConcurso, f.expediente2.trim()] }
  else if (f.transformar && f.prefijo) b.transformar = { prefijo: f.prefijo }
  return b
}

export const ETIQUETA_CAMPO: Record<string, string> = {
  eeConcurso: 'Expediente de concurso',
  ifAutorizacion: 'IF de autorización',
  efector: 'Efector',
  codigoRegistro: 'Carrera',
  tipoCargoId: 'Puesto',
  especialidadId: 'Especialidad',
  transformacion: 'Prefijo del código del cargo',
  division: 'División en 2 cargos ENF-ATP (expedientes)',
}

export const TEXTO_AUTORIZACION: Record<EvaluacionEtapa1['autorizacion'], string> = {
  ninguna: 'No requiere autorización.',
  sgrasv: 'Requiere la autorización de SGRASV.',
  sgrasv_director: 'Requiere la autorización de SGRASV y, después, la del Director.',
}

export const ETAPAS = ['Caratulación', 'Jurado y llamado', 'Inscripción y examen', 'IFACS / INSAL', 'Designación'] as const

/** Concurso cerrado: finalizado o suspendido (cargo No vigente). Solo lectura. */
export function esConcursoCerrado(c: Pick<ConcursoDimDetalle, 'estado'>): boolean {
  return c.estado === 'finalizado' || c.estado === 'suspendido'
}

export interface PermisosEtapa1 {
  puedeEditar: boolean
  esSgrasv: boolean
}

/** ¿La etapa 1 se muestra en solo lectura y por qué? null = editable. */
export function motivoSoloLectura(c: ConcursoDimDetalle, p: PermisosEtapa1): string | null {
  if (!p.puedeEditar) return 'No tenés permiso para editar este concurso.'
  if (esConcursoCerrado(c)) return 'El concurso está finalizado o suspendido.'
  if (c.esNoConcursable) return `El cargo ${c.codigoCargo} no se concursa: las jefaturas ENF-J, TEC-J, SGAII-J, EG-J y los cargos EG se designan.`
  if (c.cargoNoVigente) return `El cargo ${c.codigoCargo} no está vigente: no puede tener concurso.`
  if (!c.etapa1 && c.etapaActual > 1) return 'La etapa 1 ya está completa: sus datos no se pueden modificar.'
  return null
}
