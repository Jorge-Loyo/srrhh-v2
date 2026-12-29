// =============================================================================
// SRRHH v2 — Tipos compartidos entre API y Web
// =============================================================================
// Fuente de verdad para los contratos de datos entre frontend y backend.
// Cualquier cambio aquí se refleja automáticamente en ambos lados.
// =============================================================================

// -----------------------------------------------------------------------------
// ENUMS
// -----------------------------------------------------------------------------

// Reemplazados de enum a const+type para compatibilidad con Node 22 strip-only mode
// (los enum de TypeScript requieren transpilación; const objects no)

export const EstadoCargo = {
  VIGENTE: 'vigente',
  NO_VIGENTE: 'no_vigente',
  VALIDACION_VACANTE: 'validacion_vacante',
} as const
export type EstadoCargo = (typeof EstadoCargo)[keyof typeof EstadoCargo]

// Sub-estado del cargo vigente (ocupado | vacante | concurso) — columna
// persistida, mutuamente excluyente, null cuando el cargo NO es vigente.
// Ver SPRINT_estado_subestado_cargo.md (decisión A1-corregido).
export const SubEstadoCargo = {
  OCUPADO: 'ocupado',
  VACANTE: 'vacante',
  CONCURSO: 'concurso',
} as const
export type SubEstadoCargo = (typeof SubEstadoCargo)[keyof typeof SubEstadoCargo]

export const EstadoSnapshot = {
  PROCESANDO: 'procesando',
  PENDIENTE: 'pendiente',
  APROBADO: 'aprobado',
  RECHAZADO: 'rechazado',
  ERROR: 'error',
} as const
export type EstadoSnapshot = (typeof EstadoSnapshot)[keyof typeof EstadoSnapshot]

export const TipoDiff = {
  NUEVO: 'nuevo',
  MODIFICADO: 'modificado',
  ELIMINADO: 'eliminado',
} as const
export type TipoDiff = (typeof TipoDiff)[keyof typeof TipoDiff]

export const TipoConcurso = {
  CPH: 'cph',
  CEETPS: 'ceetps',
} as const
export type TipoConcurso = (typeof TipoConcurso)[keyof typeof TipoConcurso]

// Motivo por el que se abre el concurso — campo libre en el legacy,
// acá tipificado para filtros y reportes.
export const MotivoConcurso = {
  BAJA: 'baja',
  AMPLIACION: 'ampliacion',
  COBERTURA_POU: 'cobertura_pou',
  JEFATURA: 'jefatura',
  OTRO: 'otro',
} as const
export type MotivoConcurso = (typeof MotivoConcurso)[keyof typeof MotivoConcurso]

export const EstadoConcursoCph = {
  NO_INICIADO: 'no_iniciado',
  ACTIVO: 'activo',
  FINALIZADO: 'finalizado',
  SUSPENDIDO: 'suspendido',
} as const
export type EstadoConcursoCph = (typeof EstadoConcursoCph)[keyof typeof EstadoConcursoCph]

export const EstadoConcursoCeetps = {
  SIN_AUTORIZAR: 'sin_autorizar',
  AUTORIZADO: 'autorizado',
  EN_PROCESO: 'en_proceso',
  FINALIZADO: 'finalizado',
  DESIERTO: 'desierto',
} as const
export type EstadoConcursoCeetps = (typeof EstadoConcursoCeetps)[keyof typeof EstadoConcursoCeetps]

// RBAC dinámico — reemplaza el enum fijo de roles. Los roles viven en la tabla
// `roles` (editable por el admin desde /configuracion/permisos), no en código.
export interface Role {
  id: string
  slug: string
  nombre: string
  descripcion: string | null
  esSistema: boolean
  activo: boolean
  permisos?: { permiso: Permiso }[]
}

export interface Permiso {
  id: string
  modulo: string
  accion: string
  descripcion: string | null
}

// -----------------------------------------------------------------------------
// ENTIDADES BASE (respuestas de la API)
// -----------------------------------------------------------------------------

export interface Persona {
  id: string
  cuil: string
  numeroDoc: string | null
  tipoDoc: string | null
  apellidoNombre: string
  fechaNacimiento: string | null
  sexo: string | null
  // Especialidad del cargo vigente de la persona. S21-5: ya NO es una columna
  // de `personas` (se eliminó), la API la deriva en runtime desde el Cargo
  // vigente (especialidad_puesto del catálogo, con fallback a especialidad_legacy).
  // Se mantiene en el contrato de respuesta porque la consumen varias vistas.
  especialidadPrincipal: string | null
  activo: boolean
  createdAt: string
  updatedAt: string
}

// Devuelto por GET /api/v1/personas — Persona + el puesto de su ocupación
// vigente (Cargo.literalPuesto, texto libre, `null` si no tiene ocupación
// vigente). No es un campo de Persona en sí, por eso no vive en el tipo base.
export interface PersonaListItem extends Persona {
  puesto: string | null
  idSial: string | null
  // S21-5: ya no es columna de personas — el backend la deriva en runtime del
  // cargo vigente (catálogo, con fallback al snapshot legacy).
  especialidadPrincipal: string | null
  especialidadCph: string | null
  // Del puesto principal (vigente primero): efector, carrera, cargo y situación de revista.
  efector?: string | null
  codigoRegistro?: string | null
  codigoCargo?: string | null
  situacionRevista?: string | null
  puestoVigente?: boolean | null
}

// Devuelto por GET /api/v1/puestos y GET /api/v1/cargos/puestos — S20-7:
// catálogo real PuestoCargo (FK), con sus EspecialidadPuesto anidadas.
// Alimenta el filtro en cascada de PersonasPage/CargosPage: la mayoría de
// los puestos no médicos nunca tienen especialidad (`especialidades: []`).
export interface PuestoCatalogoEspecialidad {
  id: string
  nombre: string
}

export interface Puesto {
  id: string
  puesto: string
  especialidades: PuestoCatalogoEspecialidad[]
}

export interface Hospital {
  id: string
  sigla: string
  nombre: string
  universoTotalizador: string | null
  tipo: string | null
  monovalencia: string | null
  // Metadata del maestro "Siglas MSGC" (ver scripts/import-hospitales-siglas.ts).
  nombreResumido: string | null
  comuna: string | null
  coordenadas: string | null
  tamanio: string | null
  tipificacionSsah: string | null
  activo: boolean
}

export interface Escalafon {
  id: string
  codigo: string
  nombre: string
  activo: boolean
  /** Códigos de registro del escalafón (los usa la etiqueta de carrera cuando `codigo` no es numérico). */
  codigosRegistro?: { codigo: string }[]
}

export interface CodigoRegistro {
  id: string
  codigo: string
  literal: string
  escalafonId: string
}

export interface Cargo {
  id: string
  idSial: string
  codigo: string | null
  hospitalId: string
  escalafonId: string
  codigoRegistroId: string | null
  literalPuesto: string | null
  especialidad: string | null // @deprecated — usar especialidadLegacy
  especialidadLegacy: string | null
  especialidadId: string | null
  especialidadPuestoId: string | null
  // S21-8: especialidad resuelta del catálogo (fuente de verdad). El backend la
  // incluye vía la relación; los documentos exportables la prefieren sobre
  // especialidadLegacy (snapshot que dejó de mantenerse al día).
  especialidadPuesto?: { id: string; nombre: string } | null
  agrupador: string | null
  unificadorPuesto: string | null
  regimen: string | null
  // S2-17: repartición y clasificaciones SIAL
  codigoRepa: string | null
  descripcionRepa: string | null
  codAgrupamiento: string | null
  agrupamiento: string | null
  puestoCodigoSial: string | null
  estado: EstadoCargo
  // S8A-1: días en estado actual (calculado por el backend)
  estadoDesde: string | null
  // Sub-estado persistido del cargo vigente (null si no es vigente, o si el
  // backfill todavía no corrió). Los consumidores leen esta columna; mientras
  // esté en null, usan `ocupado` como fallback transitorio (ver D4 del plan).
  subEstado: SubEstadoCargo | null
  ocupado: boolean
  ocupadoDesde: string | null
  // S7-1/S7-2: campos de trazabilidad de alta manual
  expediente: string | null
  fechaDesde: string | null
  // Persona que ocupa el cargo actualmente (solo en listado, null si vacante)
  personaOcupante: (Pick<Persona, 'id' | 'apellidoNombre' | 'cuil'> & { idSialRol: string }) | null
  createdAt: string
  updatedAt: string
  // S18-1: retención y cadena
  tipoOrigen: TipoOrigen
  cargoRetenidoId: string | null
  cargoBaseId: string | null
  periodoDesde: string | null
  periodoHasta: string | null
  periodoRenovado: boolean
  fechaRenovacion: string | null
  // Relaciones expandidas (opcionales)
  hospital?: Hospital
  escalafon?: Escalafon
  codigoRegistro?: CodigoRegistro | null
  // Etiquetas asignadas (aplanadas desde la tabla join por el backend; hoy las
  // incluye el detalle GET /cargos/:id).
  etiquetas?: Etiqueta[]
}

export interface Ocupacion {
  id: string
  personaId: string
  cargoId: string
  idSialRol: string
  cuilYRol: string | null
  situacionRevista: string | null
  desde: string | null
  hasta: string | null
  codigoJefaturas: string | null
  jefeEscalafon: string | null
  documentacionJefatura: string | null
  comentariosJefaturas: string | null
  comision: string | null
  repaComision: string | null
  codSituacion: string | null
  documentacionDelRol: string | null
  documentacionBaja: string | null
  cargoDesdeFecha: string | null
  cargoHastaFecha: string | null
  fechaBloqueo: string | null
  bloqueoComentario: string | null
  bloqMotivo: string | null
  snapshotId: string | null
  createdAt: string
  updatedAt: string
  // Relaciones expandidas (opcionales)
  persona?: Persona
  cargo?: Cargo
}

// Ocupacion con cargo siempre expandido — usado en PersonaDetail
export interface OcupacionConCargo extends Ocupacion {
  cargo: Cargo & { hospital: Hospital; escalafon: Escalafon; codigoRegistro: CodigoRegistro | null }
  // JCAT del puesto en el padrón: con valor, la persona conduce la repartición (cargo de jefe).
  jcat?: string | null
  // Cargo base que el jefe tiene adentro de su jefatura (ENF-J / TEC-J / SGAII-J): código de esa jefatura.
  cargoBaseDe?: string | null
}

export interface PadronSnapshot {
  id: string
  fechaAsignada: string
  filename: string
  totalRegistros: number
  estado: EstadoSnapshot
  pasoActual: string | null
  errorMsg: string | null
  // Guarda contra padrón parcial: ratio totalRegistros / total del último
  // aprobado y texto de advertencia cuando el padrón vino sospechosamente chico.
  // null = la guarda no aplicó (primer padrón) o el ratio fue normal.
  ratioTamano: number | null
  advertenciaTamano: string | null
  aprobadoAt: string | null
  createdAt: string
  procesadoPor: { username: string } | null
  aprobadoPor: { username: string } | null
}

// Devuelto por GET /padron/snapshots/:id/estado (getSnapshotEstadoService) —
// subconjunto de PadronSnapshot, para pollear mientras runPipeline() corre.
export type SnapshotEstadoResponse = Pick<
  PadronSnapshot,
  'id' | 'estado' | 'pasoActual' | 'errorMsg' | 'totalRegistros'
>

// Devuelto por POST /padron/upload (uploadPadronService)
export interface UploadPadronResponse {
  snapshotId: string
  fechaAsignada: string
  totalRegistros: number
}

export interface PadronDiff {
  id: string
  snapshotId: string
  tipo: TipoDiff
  idSialRol: string
  campo: string | null
  valorAnterior: string | null
  valorNuevo: string | null
  // null = pendiente, true = aprobado, false = rechazado
  aprobado: boolean | null
  codigoPreview?: string | null // solo en tab nuevos pendientes: código que se generaría
  codigoReal?: string | null // solo en tab nuevos aprobados: código real asignado
  codigoReutilizado?: boolean // true si el cargo proviene de un concurso CPH vinculado
  concursoCodigo?: string | null // código del cargo del concurso (cuando codigoReutilizado=true)
  apellidoNombre?: string | null // modificados y eliminados: nombre de la persona
  clasificacionEliminado?: 'en_validacion' | 'sin_persona' | null // solo eliminados (baja_previa)
  codigoCargo?: string | null // solo eliminados: código del cargo en la BD
  siglas?: string | null // solo eliminados: sigla del hospital
  escalafon?: string | null // solo eliminados: nombre del escalafón
  createdAt: string
}

export interface Concurso {
  id: string
  personaId: string | null
  cargoId: string
  hospitalId: string
  origen: string
  fechaVacante: string
  motivo: string | null
  expediente: string | null
  tipoConcurso: TipoConcurso | null
  motivoConcurso: string | null
  // Paso 2a: fecha en que SGRASV autorizó un concurso de cargo nuevo (null = sin autorizar)
  autorizadoAt?: string | null
  createdAt: string
  // Relaciones expandidas
  persona?: Persona
  cargo?: Cargo
  hospital?: Hospital
  baja?: Baja | null
}

// Etiqueta reutilizable que se asigna a concursos (y otras entidades) para
// agruparlos. Relación N:M — un concurso puede tener varias etiquetas.
export interface Etiqueta {
  id: string
  nombre: string
  color: string | null
  activo: boolean
  createdAt: string
}

// Body para asignar/desasignar una etiqueta a una entidad.
export interface AsignarEtiquetaRequest {
  entidad: 'cargo' | 'concurso_cph' | 'baja' | 'solicitud_alta'
  entidadId: string
}

// Body para crear una etiqueta nueva.
export interface CrearEtiquetaRequest {
  nombre: string
  color?: string
}

// S4-4: estado/subEstado/subEstado3 son calculados por el backend
// (calcConcursoCph, apps/api/.../concursos-cph/concursosCph.calc.ts) en cada
// create/PATCH — no forman parte de PatchConcursoCphRequest más abajo.
/** Paso 5a: entrada del historial de correcciones de tipo de un concurso. */
export interface CorreccionTipoConcurso {
  id: string
  fecha: string
  tipoOrigen: 'cph' | 'ceetps'
  tipoDestino: 'cph' | 'ceetps'
  motivo: string
  usuario: string | null
}

export interface ConcursoCph {
  id: string
  concursoId: string
  cargoId: string
  hospitalId: string
  estado: EstadoConcursoCph
  subEstado: string | null
  subEstado3: string | null
  especialidadSolicitada: string | null
  // Puesto solicitado, si difiere del de la baja (cargo.literalPuesto) —
  // usado por los documentos exportables (Validación/Autorización).
  puestoSolicitado: string | null
  // S20-3: FK real al catálogo — puestoSolicitado/especialidadSolicitada
  // quedan como snapshot de auditoría.
  puestoCargoSolicitadoId: string | null
  especialidadPuestoSolicitadaId: string | null
  eeBaja: string | null
  fechaBaja: string | null
  eeConcurso: string | null
  fechaEeConcurso: string | null
  ifAutorizacion: string | null
  // Paso 5a: correcciones de tipo (CPH <-> CEETPS) del concurso, más reciente primero
  correccionesTipo?: CorreccionTipoConcurso[]
  // Paso 2a (solo GET /concursos-cph/:id): autorización pendiente y último rechazo
  autorizacionPendiente?: { id: string; resolverPorRolSlug: string; createdAt: string } | null
  ultimaAutorizacionRechazada?: {
    id: string
    observaciones: string | null
    resueltaAt: string
    resueltaPor: string | null
  } | null
  fechaAutorizacion: string | null
  sorteoJurado: string | null
  tipoGestion: 'centralizado' | 'descentralizado' | null
  disposicion: string | null
  fechaInscDesde: string | null
  fechaInscHasta: string | null
  inscripcionCerrada: boolean
  fechaCierreInscripcion: string | null
  presentadosConfirmados: boolean
  ordenMeritoConfirmado: boolean
  fechaExamen: string | null
  fechaOrdenMerito: string | null
  fechaIfacs: string | null
  fechaInsal: string | null
  eeDesignacion: string | null
  cargaDocumentacion: boolean | null
  fechaAptoMedico: string | null
  fechaIte: string | null
  proyectoResolucion: boolean | null
  resoALaFirma: boolean | null
  resolucionDesignacion: string | null
  fechaResolucion: string | null
  cargoSial: string | null
  dispoDesierta: string | null
  fechaDispoDesierta: string | null
  cantidadCargos: number
  personaDesignadaId: string | null
  // Carga manual por referencia (Paso 2): designado que no está en la BD de
  // personas. Sólo referencia (no crea Persona); la Persona real se vincula
  // cuando el padrón la traiga. designadoRefIdSialRol = id_sial_rol tipeado
  // por el operador para el match directo.
  designadoRefCuil: string | null
  designadoRefNombre: string | null
  designadoRefIdSialRol: string | null
  suspendido: boolean
  ifacs: string | null
  insal: string | null
  // Respuesta al INSAL (Etapa 4 — propuesta, no designación oficial; esa es
  // en Etapa 5). null = sin respuesta, true = aceptó el cargo.
  insalAceptado: boolean | null
  // Ids de InscriptoConcurso que fueron propuestos y rechazaron el cargo.
  insalRechazados: string[]
  // Etapa 4 — inscripto del orden de mérito reservado para el INSAL (FK a
  // InscriptoConcurso, no al padrón). La designación oficial contra el padrón
  // es en Etapa 5 (personaDesignadaId).
  inscriptoReservadoId: string | null
  // Etapa 5 — validación contra el padrón semanal: true cuando la persona
  // aparece con un id SIAL rol cuyo cargo coincide en carrera y especialidad
  // con el concurso.
  validado: boolean
  validadoAt: string | null
  validadoIdSialRol: string | null
  cambioEspecialidad: boolean
  motivoCambioEspecialidad: string | null
  qInscriptos: number | null
  pendienteAutorizacion: boolean
  aprobadoDirector: boolean
  siglaSolicitada: string | null
  codigoRegistroSolicitadoId: string | null
  observaciones: string | null
  createdAt: string
  updatedAt: string
  // Relaciones expandidas (GET /:id y listado)
  concurso?: Concurso
  hospital?: Hospital
  personaDesignada?: Persona
  // Etiquetas asignadas (aplanadas desde la tabla join por el backend)
  etiquetas?: Etiqueta[]
  // Paso 5b: salto a designación desde una orden de mérito existente.
  // saltoOm viene solo en GET /:id (null si no hubo salto).
  saltoOmAt?: string | null
  saltoOm?: SaltoOmConcurso | null
}
// Paso 5b — datos del salto por orden de mérito (GET /concursos-cph/:id).
export interface SaltoOmConcurso {
  at: string
  integrante: { id: string; posicion: number; apellidoNombre: string; cuil: string }
  ordenMeritoId: string | null
  concursoOrigen: { id: string; codigo: string | null } | null
  tipoGestionOrigen: string | null
  pasosResueltos: string[]
  // Nombre de quien hizo el salto (audit_log); null si no se pudo determinar.
  usuario: string | null
}
// Paso 5b — GET /concursos-cph/:id/om-disponibles
export interface OmDisponibleIntegrante {
  id: string
  posicion: number
  apellidoNombre: string
  cuil: string
}
export interface OmDisponible {
  id: string
  concursoOrigen: {
    id: string
    codigo: string | null
    tipoGestion: 'centralizado' | 'descentralizado' | null
    hospital: { sigla: string | null; nombre: string | null }
  }
  especialidad: string
  puesto: string | null
  expediente: string | null
  fechaPublicacion: string
  vigenteHasta: string
  // Avisos de la regla de gestión (centralizado/descentralizado). Nunca bloquean.
  advertencias: string[]
  integrantes: OmDisponibleIntegrante[]
}
export type MotivoNoHabilitadoOm =
  | 'solo_nuevo_cargo'
  | 'sin_tipo_gestion'
  | 'concurso_finalizado'
  | 'concurso_suspendido'
  | 'etapa_avanzada'
  | 'ya_resuelto'
  | 'sin_especialidad'
export interface OmDisponiblesResponse {
  habilitado: boolean
  motivoNoHabilitado: MotivoNoHabilitadoOm | null
  tipoGestionDestino: 'centralizado' | 'descentralizado' | null
  ordenes: OmDisponible[]
}

// Cronograma del proceso concursal CEETPS (Etapa 3): un hito por fila, con su fecha.
// El orden es el del cronograma de referencia (publicación → adjudicación).
export const CRONOGRAMA_CEETPS_PASOS = [
  { key: 'publicacion_normativa', label: 'Publicación normativa del concurso en web' },
  { key: 'inscripcion_desde', label: 'Inscripción y entrega de documentación — desde' },
  { key: 'inscripcion_hasta', label: 'Inscripción y entrega de documentación — hasta' },
  { key: 'analisis_admisibilidad', label: 'Análisis de admisibilidad' },
  { key: 'comunicacion_admitidos', label: 'Comunicación de nómina de inscriptos admitidos y no admitidos' },
  { key: 'reclamos_admisibilidad', label: 'Recepción de reclamos sobre admisibilidad' },
  { key: 'respuesta_jurado_admisibilidad', label: 'El jurado responde los casos presentados (admisibilidad)' },
  { key: 'examen', label: 'Examen' },
  { key: 'comunicacion_resultado_examen', label: 'Comunicación del resultado del examen' },
  { key: 'reclamos_nota_examen', label: 'Recepción de reclamos sobre la nota de examen' },
  { key: 'respuesta_jurado_examen', label: 'El jurado responde los casos presentados (examen)' },
  { key: 'analisis_curricular', label: 'Análisis curricular' },
  { key: 'comunicacion_resultado_cv', label: 'Comunicación del resultado del análisis de CV' },
  { key: 'comunicacion_resultado_reclamos', label: 'Comunicación del resultado de reclamos y nómina que pasa a entrevista' },
  { key: 'entrevistas_desde', label: 'Entrevistas — desde' },
  { key: 'entrevistas_hasta', label: 'Entrevistas — hasta' },
  { key: 'comunicacion_orden_merito', label: 'Comunicación de orden de mérito final' },
  { key: 'adjudicacion_cargos', label: 'Adjudicación de cargos' },
] as const

export type ClaveCronogramaCeetps = (typeof CRONOGRAMA_CEETPS_PASOS)[number]['key']

// ── Cadena de fechas de un concurso CEETPS ───────────────────────────────────
// Las fechas del concurso no pueden ir "para atrás": cada una debe ser igual o
// posterior a todas las anteriores de la cadena y igual o anterior a las
// posteriores. Se valida al cargar (front) y al guardar (backend), con esta misma
// función. Solo se controla la fecha que se está cambiando, así un concurso viejo
// con fechas desordenadas no bloquea ediciones que no tocan esas fechas.
// "Adjudicación de cargos" queda fuera de la cadena general (solo se compara con
// las del cronograma) porque puede ocurrir después de la designación.
export const CADENA_FECHAS_CEETPS: readonly { clave: string; etiqueta: string }[] = [
  { clave: 'fechaCaratulacion', etiqueta: 'Fecha de caratulación' },
  { clave: 'fechaAutorizacion', etiqueta: 'Fecha de autorización' },
  ...CRONOGRAMA_CEETPS_PASOS.filter((p) => p.key !== 'adjudicacion_cargos').map((p) => ({
    clave: `cronograma.${p.key}`,
    etiqueta: p.label,
  })),
  { clave: 'fechaIfacs', etiqueta: 'Fecha IFACS' },
  { clave: 'fechaInsal', etiqueta: 'Fecha INSAL' },
  { clave: 'fechaAptoMedico', etiqueta: 'Fecha apto médico' },
  { clave: 'fechaDispoDesignacion', etiqueta: 'Fecha de disposición' },
]

export type FechasCadenaCeetps = Record<string, string | null | undefined>

function soloFecha(v: string | null | undefined): string | null {
  const f = (v ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : null
}

function fechaLegible(f: string): string {
  const [a, m, d] = f.split('-')
  return `${d}/${m}/${a}`
}

/** Aplana un concurso CEETPS (o un parche) a { clave: 'YYYY-MM-DD' } con las claves de la cadena. */
export function aplanarFechasCeetps(
  c: {
    fechaCaratulacion?: string | null
    fechaAutorizacion?: string | null
    fechaIfacs?: string | null
    fechaInsal?: string | null
    fechaAptoMedico?: string | null
    fechaDispoDesignacion?: string | null
    cronograma?: Partial<Record<string, string | null>> | null
  } | null | undefined,
): FechasCadenaCeetps {
  const out: FechasCadenaCeetps = {}
  if (!c) return out
  for (const k of [
    'fechaCaratulacion',
    'fechaAutorizacion',
    'fechaIfacs',
    'fechaInsal',
    'fechaAptoMedico',
    'fechaDispoDesignacion',
  ] as const) {
    if (k in c) out[k] = soloFecha(c[k])
  }
  if (c.cronograma) {
    for (const [k, v] of Object.entries(c.cronograma)) out[`cronograma.${k}`] = soloFecha(v)
  }
  return out
}

/**
 * Mensaje de error si algún cambio rompe el orden de la cadena; null si está bien.
 * `actual` y `cambios` están aplanados (ver aplanarFechasCeetps). Un valor null/''
 * en `cambios` borra la fecha y no se valida.
 */
export function errorEnCadenaFechas(
  actual: FechasCadenaCeetps,
  cambios: FechasCadenaCeetps,
): string | null {
  const unidas: FechasCadenaCeetps = { ...actual }
  for (const [k, v] of Object.entries(cambios)) unidas[k] = soloFecha(v)

  const cronograma = CRONOGRAMA_CEETPS_PASOS.map((p) => ({
    clave: `cronograma.${p.key}`,
    etiqueta: p.label,
  }))

  for (const [clave, nuevo] of Object.entries(cambios)) {
    const valor = soloFecha(nuevo)
    if (!valor) continue
    if (valor === soloFecha(actual[clave])) continue // sin cambio

    // Cadena donde vive la fecha: la general, o solo el cronograma para "adjudicación".
    const cadena = CADENA_FECHAS_CEETPS.some((e) => e.clave === clave)
      ? CADENA_FECHAS_CEETPS
      : cronograma.some((e) => e.clave === clave)
        ? cronograma
        : null
    if (!cadena) continue
    const pos = cadena.findIndex((e) => e.clave === clave)
    const propia = cadena[pos]!
    for (let i = 0; i < cadena.length; i++) {
      if (i === pos) continue
      const otra = cadena[i]!
      const f = soloFecha(unidas[otra.clave])
      if (!f) continue
      if (i < pos && valor < f) {
        return `«${propia.etiqueta}» (${fechaLegible(valor)}) no puede ser anterior a «${otra.etiqueta}» (${fechaLegible(f)}).`
      }
      if (i > pos && valor > f) {
        return `«${propia.etiqueta}» (${fechaLegible(valor)}) no puede ser posterior a «${otra.etiqueta}» (${fechaLegible(f)}).`
      }
    }
  }
  return null
}

// Jurado CEETPS (Etapa 2): asignación manual. Datos de la persona congelados al asignar.
export interface MiembroJuradoCeetpsDto {
  id: string
  personaId: string
  rol: 'titular' | 'suplente'
  orden: number
  apellidoNombre: string
  cuil: string
  hospitalNombre: string | null
  puesto: string | null
}

export interface JuradoCeetpsDto {
  cantTitulares: number | null
  cantSuplentes: number | null
  miembros: MiembroJuradoCeetpsDto[]
}

// Inscripto CEETPS (Etapa 3). Los flags pasa* los calcula el backend contra los
// puntajes mínimos del concurso: null = todavía no se puede determinar.
export interface InscriptoCeetpsDto {
  id: string
  concursoCeetpsId: string
  apellido: string
  nombre: string
  dni: string | null
  cuil: string | null
  email: string | null
  telefono: string | null
  observaciones: string | null
  entregoDocumentacion: boolean
  admitido: boolean | null
  motivoNoAdmision: string | null
  reclamoAdmisibilidad: boolean
  resultadoReclamoAdmisibilidad: string | null
  presentoExamen: boolean
  notaExamen: number | null
  reclamoExamen: boolean
  resultadoReclamoExamen: string | null
  puntajeCv: number | null
  puntajeEntrevista: number | null
  ordenMerito: number | null
  pasaAdmision: boolean | null
  pasaExamen: boolean | null
  pasaCv: boolean | null
  pasaEntrevista: boolean | null
  finalista: boolean
  // Empate en las tres notas del orden de mérito (se desempató por apellido).
  empate: boolean
  createdAt: string
  updatedAt: string
}

export interface ConcursoCeetps {
  id: string
  concursoId: string
  cargoId: string
  hospitalId: string
  escalafonId: string
  estado: EstadoConcursoCeetps
  // Sub-estado granular dentro del estado principal (calculado server-side).
  // Valores: 'EXP_CARATULADO' | 'DISPO_LLAMADO' | 'IFACS' | 'INSAL' |
  //          'TAD' | 'DISPO_DESIGNACION' | 'A_AUTORIZACION' | null
  subEstado: string | null
  // ── Proceso previo al concurso ──────────────────────────────────────────
  expedienteConcurso: string | null
  // Paso 2b: IF de autorización de apertura (obligatorio con el expediente en nuevo_cargo)
  ifAutorizacion: string | null
  fechaCaratulacion: string | null
  fechaAutorizacion: string | null
  tipificadorOrigen: string | null
  // ── Puesto solicitado ───────────────────────────────────────────────────
  puestoCargoSolicitadoId: string | null
  puestoSolicitado: string | null
  dispoLlamado: string | null
  tipoGestion: 'centralizado' | 'descentralizado' | null
  // ── Carga horaria / apertura (Enfermería/Técnicos) ──────────────────────
  // Usados por los documentos exportables (Validación/Autorización).
  cargaHoraria: number | null
  apertura2x18: boolean
  informeApertura: string | null
  expedienteConcurso2: string | null
  // ── Cambio de especialidad ──────────────────────────────────────────────
  // No dispara flujo de autorización: solo documenta el cambio con el
  // expediente/informe respaldatorio (igual que CPH).
  cambioEspecialidad: boolean
  docCambioEspecialidad: string | null
  // ── IFACS / INSAL ───────────────────────────────────────────────────────
  cantidadCargos: number
  fechaIfacs: string | null
  fechaInsal: string | null
  // ── Designación ─────────────────────────────────────────────────────────
  expedienteDesignacion: string | null
  dispoDesignacion: string | null
  resolucionDesignacion: string | null
  puestoDesignado: string | null
  estadoApto: string | null
  numeroAptoMedico: string | null
  fechaProyectoDispo: string | null
  altaSial: boolean | null
  codigoSial: string | null
  personaDesignadaId: string | null
  // Designado cargado por referencia (aún sin persona en el padrón)
  designadoRefCuil: string | null
  designadoRefNombre: string | null
  designadoRefIdSialRol: string | null
  // Fecha de inicio que se pidió al confirmar la designación (informativa: la ocupación sale de la carga semanal).
  designadoFechaDesde?: string | null
  // Etapa 5 (dispoDesignacion, arriba, es la "Disposición de designación").
  cargaDocumentacion: boolean | null
  tramiteDesignacion: 'tad' | 'gene1303' | null
  fechaAptoMedico: string | null
  fechaDispoDesignacion: string | null
  resolucionConvalidacion: string | null
  proyectoResolucion: boolean | null // "Designación a la firma"
  resoALaFirma: boolean | null // "Resolución a la firma"
  fechaResolucion: string | null
  // Etapa 4: reserva del candidato para el INSAL
  insalAceptado: boolean | null
  insalRechazados: string[]
  inscriptoReservadoId: string | null
  // Etapa 2: lugares del jurado (la asignación es manual)
  juradoCantTitulares: number | null
  juradoCantSuplentes: number | null
  // Etapa 3: puntaje mínimo de cada paso y fechas del cronograma
  puntajeMinimoExamen: number | null
  puntajeMinimoCv: number | null
  puntajeMinimoEntrevista: number | null
  cronograma: Partial<Record<ClaveCronogramaCeetps, string | null>>
  observaciones: string | null
  createdAt: string
  updatedAt: string
  // Relaciones expandidas (GET /:id y listado)
  concurso?: Concurso
  hospital?: Hospital
  escalafon?: Escalafon
  personaDesignada?: Persona
  // Paso 5a: correcciones de tipo (CPH <-> CEETPS) del concurso, más reciente primero
  correccionesTipo?: CorreccionTipoConcurso[]
  // Paso 2b (solo GET /concursos-ceetps/:id, nuevo_cargo sin autorizar): autorización
  // pendiente y último rechazo. Misma forma que en ConcursoCph.
  autorizacionPendiente?: { id: string; resolverPorRolSlug: string; createdAt: string } | null
  ultimaAutorizacionRechazada?: {
    id: string
    observaciones: string | null
    resueltaAt: string
    resueltaPor: string | null
  } | null
}

export interface Usuario {
  id: string
  username: string
  email: string
  // Clave de vinculación del usuario ("de ahora en más"), inmutable para el
  // propio usuario. Opcional/nullable: los usuarios viejos pueden no tenerlo
  // hasta el backfill (CUIL provisorio con prefijo '00').
  cuil?: string | null
  nombre?: string | null
  apellido?: string | null
  rol: string // display: role.nombre (editable por el admin — no usar para gating de UI)
  rolSlug: string // estable, usar esto para comparar en el frontend (ej. rolSlug === 'admin')
  roleId: string
  hospitalId: string | null
  activo: boolean
  createdAt: string
  // Solo viene en la respuesta de login (no en GET /usuarios) — lo consume el
  // helper can() del frontend. Opcional porque el resto de los endpoints que
  // devuelven Usuario no lo calculan.
  permisos?: { modulo: string; accion: string }[]
}

// S10-1 — Notificaciones persistidas
export const TipoNotificacion = {
  CONCURSO_ESTANCADO:     'concurso_estancado',
  BAJA_PENDIENTE:         'baja_pendiente',
  AUTORIZACION_PENDIENTE: 'autorizacion_pendiente',
  AUTORIZACION_RESUELTA:  'autorizacion_resuelta',
  CONCURSO_INICIADO:      'concurso_iniciado',
  VENCIMIENTO_CONDUCCION: 'vencimiento_conduccion',
  CONCURSO_ASIGNADO:      'concurso_asignado',
  VENCIMIENTO_PUESTO:     'vencimiento_puesto',
} as const
export type TipoNotificacion = (typeof TipoNotificacion)[keyof typeof TipoNotificacion]

export interface Notificacion {
  id: string
  tipo: TipoNotificacion
  rolSlug: string
  titulo: string
  mensaje: string
  origenTipo: string | null
  origenId: string | null
  origenKey: string | null
  leida: boolean
  creadaAt: string
  leidaAt: string | null
}

export interface NotificacionFilters {
  page?: number
  limit?: number
  tipo?: TipoNotificacion
  // Varios tipos a la vez (pestañas que agrupan tipos); el hook los manda separados por coma.
  tipos?: TipoNotificacion[]
  soloNoLeidas?: boolean
}

// GET /notificaciones/:id/detalle — resuelve el origen para el modal ("qué pasó")
interface HospitalRef {
  sigla: string
  nombre: string
}
interface CargoCreadoDetalle {
  id: string
  codigo: string | null
  literalPuesto: string | null
  especialidadLegacy: string | null
  fechaDesde: string | null
  estado: string
  hospital: HospitalRef
  escalafon: { nombre: string }
}
interface CargoRef {
  codigo: string | null
  literalPuesto: string | null
}

export type NotificacionDetalle =
  | {
      tipo: 'alta_cargo'
      estado: string
      solicitud: {
        hospital: HospitalRef
        escalafon: { nombre: string }
        literalPuesto: string
        especialidad: string | null
        cantidad: number
        expediente: string | null
      }
      cargosCreados: CargoCreadoDetalle[]
    }
  | {
      tipo: 'concurso_cph'
      estado: string | null // estado de la autorización si vino de ese flujo; null si vino de una alerta de estancamiento
      concurso: {
        cargo: CargoRef
        hospital: HospitalRef
        estadoConcurso: string
        subEstado: string | null
        especialidadSolicitada: string | null
        puestoSolicitado: string | null
      }
    }
  | {
      tipo: 'baja'
      cargo: CargoRef
      hospital: HospitalRef
      persona: { apellidoNombre: string } | null
      fechaBaja: string
      motivo: string | null
      estado: string
    }
  | {
      tipo: 'concurso_ceetps'
      estado?: string | null // estado de la autorización si vino de ese flujo
      concurso: {
        cargo: CargoRef
        hospital: HospitalRef
        estadoConcurso: string
        subEstado: string | null
      }
    }

// S13 — Autorizaciones
export const TipoAutorizacion = {
  CONCURSO_CPH: 'concurso_cph',
  ALTA_CARGO: 'alta_cargo',
  BAJA_CARGO: 'baja_cargo',
  CONCURSO_CEETPS: 'concurso_ceetps',
} as const
export type TipoAutorizacion = (typeof TipoAutorizacion)[keyof typeof TipoAutorizacion]

export const EstadoAutorizacion = {
  PENDIENTE: 'pendiente',
  APROBADA: 'aprobada',
  RECHAZADA: 'rechazada',
} as const
export type EstadoAutorizacion = (typeof EstadoAutorizacion)[keyof typeof EstadoAutorizacion]

export const SolicitudAltaEstado = {
  PENDIENTE: 'pendiente',
  APROBADA: 'aprobada',
  RECHAZADA: 'rechazada',
} as const
export type SolicitudAltaEstado = (typeof SolicitudAltaEstado)[keyof typeof SolicitudAltaEstado]

export const EstadoBaja = {
  PENDIENTE: 'pendiente',
  CONFIRMADA: 'confirmada',
  ANULADA: 'anulada',
} as const
export type EstadoBaja = (typeof EstadoBaja)[keyof typeof EstadoBaja]

export interface Baja {
  id: string
  cargoId: string
  hospitalId: string
  personaId: string | null
  fechaBaja: string
  tipoBaja: string | null
  motivo: string | null
  tipificadorOrigen: string | null
  eeBaja: string | null
  partidaPresupuestaria: string | null
  docRespaldatoria: string | null
  fechaPaseParalelo: string | null
  generaConcurso: boolean
  estado: EstadoBaja
  // Especialidad elegida en el formulario cuando el cargo la trae vacía.
  especialidad: string | null
  observaciones: string | null
  registradoPorId: string | null
  createdAt: string
  updatedAt: string
  // Flag calculado por el listado GET /bajas: true si el cargo.idSial figura
  // en el padrón de bajas SIAL (informativo, no persistido).
  enSial?: boolean
  // Relaciones expandidas
  cargo?: Cargo & { hospital: Hospital; escalafon: Escalafon }
  hospital?: Hospital
  persona?: Persona | null
  registradoPor?: { username: string } | null
}

export interface Autorizacion {
  id: string
  tipo: TipoAutorizacion
  referenciaId: string
  referenciaTipo: string
  estado: EstadoAutorizacion
  resolverPorRolSlug: string
  solicitadoPorId: string | null
  resueltoPorId: string | null
  observaciones: string | null
  createdAt: string
  updatedAt: string
  // Relaciones expandidas (opcionales)
  solicitadoPor?: Pick<Usuario, 'id' | 'username' | 'nombre' | 'apellido'> | null
  resueltoPor?: Pick<Usuario, 'id' | 'username'> | null
}

export interface SolicitudAlta {
  id: string
  hospitalId: string
  escalafonId: string
  codigoRegistroId: string | null
  literalPuesto: string
  especialidad: string | null
  agrupador: string | null
  unificadorPuesto: string | null
  regimen: string | null
  expediente: string | null
  desde: string | null
  cantidad: number
  esTransferencia: boolean
  estado: SolicitudAltaEstado
  solicitadoPorId: string | null
  cargosCreadosIds: string[]
  observaciones: string | null
  createdAt: string
  updatedAt: string
  // Relaciones expandidas (opcionales)
  hospital?: Hospital
  escalafon?: Escalafon
  codigoRegistro?: CodigoRegistro | null
  solicitadoPor?: Pick<Usuario, 'id' | 'username'> | null
  // S21: etiquetas asignadas (N:M vía EtiquetaSolicitudAlta). El backend
  // devuelve la fila join con la etiqueta expandida.
  etiquetas?: { etiqueta: Etiqueta }[]
  // Cargos reales creados al aprobar (uno por unidad de `cantidad`), en el orden
  // de `cargosCreadosIds`. Lo agregan GET /solicitudes-alta y GET /:id.
  cargosCreados?: SolicitudAltaCargoCreado[]
}

// Resumen de un Cargo creado por una solicitud de alta aprobada.
export interface SolicitudAltaCargoCreado {
  id: string
  codigo: string | null
  idSial: string | null
  fechaDesde: string | null
  hospital: { id: string; sigla: string } | null
  carreraCodigo: string | null
  carrera: string | null
  puesto: string | null
  especialidad: string | null
  codigoRegistro: string | null
  // Concurso del cargo (null si no tiene). detalleId = ConcursoCph.id / ConcursoCeetps.id.
  concurso: { tipo: 'cph' | 'ceetps'; detalleId: string | null } | null
}

export interface RoleJerarquia {
  rolHijoSlug: string
  rolPadreSlug: string
}

// ─── Tareas pendientes ───────────────────────────────────────────────────────
// Tarea de acción personal asignada a un usuario concreto (a diferencia de las
// notificaciones, que van por rol). Union extensible: hoy solo el rechazo de
// autorización de concurso genera tareas; se agregan tipos a medida que crecen
// los flujos. `tipo`/`estado` viajan como string (VarChar en Postgres), con el
// contrato tipado acá (mismo patrón que Notificacion.tipo).
export type TipoTareaPendiente = 'rechazo_autorizacion_concurso' | 'notificacion_dim_concurso'

export type EstadoTareaPendiente = 'pendiente' | 'resuelta'

export interface TareaPendiente {
  id: string
  tipo: TipoTareaPendiente
  estado: EstadoTareaPendiente
  usuarioDestinatarioId: string
  referenciaTipo: string
  referenciaId: string
  mensaje: string | null
  creadaPorId: string | null
  createdAt: string
  resueltaAt: string | null
  // Relaciones expandidas (opcionales)
  creadaPor?: Pick<Usuario, 'id' | 'username' | 'nombre' | 'apellido'> | null
  destinatario?: Pick<Usuario, 'id' | 'username' | 'nombre' | 'apellido'> | null
}

// -----------------------------------------------------------------------------
// DTOs — Requests
// -----------------------------------------------------------------------------

export interface LoginRequest {
  // Login multi-identificador: el usuario ingresa email, CUIL o username; el
  // backend resuelve cuál es automáticamente. `username` queda como alias
  // legacy opcional (retrocompatibilidad con clientes viejos).
  identificador: string
  username?: string
  password: string
}

export interface CreatePersonaRequest {
  cuil: string
  numeroDoc?: string
  tipoDoc?: string
  apellidoNombre: string
  fechaNacimiento?: string
  sexo?: string
}

export interface UpdatePersonaRequest {
  numeroDoc?: string
  tipoDoc?: string
  apellidoNombre?: string
  fechaNacimiento?: string
  sexo?: string
}

export interface AprobarSnapshotRequest {
  excluidos?: string[] // IDs de diffs a excluir
}

export interface CreateUsuarioRequest {
  username: string
  email: string
  nombre: string
  apellido: string
  cuil: string
  password: string
  roleId: string
  hospitalId?: string
}

export interface UpdateUsuarioRequest {
  username?: string
  email?: string
  nombre?: string
  apellido?: string
  cuil?: string
  roleId?: string
  hospitalId?: string | null
}

// S4-6 — POST /api/v1/concursos. Carga manual por ahora (el disparador
// automático "baja con genera_concurso" es S5-5, todavía no existe módulo
// de Bajas) — de ahí que `origen` sea texto libre en vez de una FK.
export interface CreateConcursoRequest {
  cargoId: string
  hospitalId: string
  personaId?: string
  origen: string
  fechaVacante: string
  motivo?: string
  expediente?: string
  tipoConcurso: TipoConcurso
  // Seed inicial opcional del ConcursoCph hijo (tipoConcurso = cph)
  especialidadSolicitada?: string
  eeBaja?: string
  fechaBaja?: string
  // Seed inicial del ConcursoCeetps hijo (tipoConcurso = ceetps) — escalafonId
  // es requerido en ese caso (ver createConcursoSchema en la API)
  escalafonId?: string
  puestoSolicitado?: string
}

// S4-3 — PATCH /api/v1/concursos-cph/:id. estado/subEstado/subEstado3 quedan
// deliberadamente afuera — los calcula el backend, ver nota en ConcursoCph.
export interface PatchConcursoCphRequest {
  especialidadSolicitada?: string | null
  puestoSolicitado?: string | null
  puestoCargoSolicitadoId?: string | null
  especialidadPuestoSolicitadaId?: string | null
  eeBaja?: string | null
  fechaBaja?: string | null
  eeConcurso?: string | null
  fechaEeConcurso?: string | null
  ifAutorizacion?: string | null
  fechaAutorizacion?: string | null
  sorteoJurado?: string | null
  tipoGestion?: 'centralizado' | 'descentralizado' | null
  disposicion?: string | null
  fechaInscDesde?: string | null
  fechaInscHasta?: string | null
  fechaExamen?: string | null
  fechaOrdenMerito?: string | null
  fechaIfacs?: string | null
  fechaInsal?: string | null
  eeDesignacion?: string | null
  cargaDocumentacion?: boolean | null
  fechaAptoMedico?: string | null
  fechaIte?: string | null
  proyectoResolucion?: boolean | null
  resoALaFirma?: boolean | null
  resolucionDesignacion?: string | null
  fechaResolucion?: string | null
  cargoSial?: string | null
  personaDesignadaId?: string | null
  dispoDesierta?: string | null
  fechaDispoDesierta?: string | null
  observaciones?: string | null
}

// S4-5 — POST /api/v1/concursos-cph/:id/suspender. `suspendido` en `false`
// reanuda — mismo endpoint para los dos sentidos.
export interface SuspenderConcursoCphRequest {
  suspendido?: boolean
  observaciones?: string
}

// -----------------------------------------------------------------------------
// DTOs — Responses
// -----------------------------------------------------------------------------

export interface AuthResponse {
  accessToken: string
  refreshToken: string
  user: Usuario
}

export interface PaginatedResponse<T> {
  data: T[]
  meta: {
    total: number
    page: number
    limit: number
    pages: number
  }
}

export interface DiffSummary {
  nuevos: number
  modificados: number // tipo='modificado' sin completado:* ni __reabrir_ocupacion__
  completados: number // tipo='modificado' con campo='completado:*' — alta de dato, no cambio
  eliminados: number
  bajasNuevas: number // tipo='eliminado' AND campo IS NULL — baja real de la semana
  bajasPrevias: number // tipo='eliminado' AND campo='baja_previa' — ya estaba en baja
  nuevosPendientes: number
  nuevosRechazados: number
  eliminadosEnValidacion: number // sub-leyenda baja_previa: cargo en validacion_vacante
  eliminadosSinPersona: number // sub-leyenda baja_previa: cargo no_vigente o vacante
}

export interface SnapshotDiffResponse {
  // Subconjunto de PadronSnapshot: getSnapshotDiffService devuelve solo estos
  // campos (no aprobadoAt/createdAt/procesadoPor/aprobadoPor).
  snapshot: Pick<PadronSnapshot, 'id' | 'fechaAsignada' | 'filename' | 'totalRegistros' | 'estado' | 'ratioTamano' | 'advertenciaTamano'>
  summary: DiffSummary
  diffs: PaginatedResponse<PadronDiff>
}

export interface ApiError {
  code: string
  message: string
  details?: unknown
}

// S4-11 — GET /api/v1/kpis/concursos-cph
export interface KpiConcursosCph {
  total: number
  porEstado: { estado: EstadoConcursoCph; total: number }[]
  porSubEstado: { subEstado: string; total: number }[]
  porSubEstado3: { subEstado3: string; total: number }[]
  porHospital: { hospitalId: string; sigla: string; nombre: string; total: number }[]
}

// S5-8 — GET /api/v1/kpis/concursos-ceetps
export interface KpiConcursosCeetps {
  total: number
  porEstado: { estado: EstadoConcursoCeetps; total: number }[]
  porEscalafon: { escalafonId: string; codigo: string; nombre: string; total: number }[]
  porHospital: { hospitalId: string; sigla: string; nombre: string; total: number }[]
}

// S6-1 — GET /api/v1/kpis/dotacion
export interface KpiDotacion {
  totalVigentes: number
  vacantes: number
  porCarrera: {
    escalafonId: string
    codigo: string
    nombre: string
    vigentes: number
    vacantes: number
  }[]
  porEfector: {
    hospitalId: string
    sigla: string
    nombre: string
    vigentes: number
    vacantes: number
  }[]
}

// S6-3 — GET /api/v1/kpis/concursos
export interface KpiConcursos {
  totalCph: number
  totalCeetps: number
  total: number
  porSubEstadoCph: { subEstado: string; total: number }[]
  tiempoPromedioPorEtapa: { etapa: string; diasPromedio: number | null; muestras: number }[]
}

// Situación de revista normalizada a lower(unaccent(trim(...))). El catálogo
// está CERRADO a estos 3 valores; un 4º valor se conserva tal cual y se reporta
// (de ahí el `| string`), nunca se fuerza a uno de los canónicos.
export type SituacionRevista = 'activo' | 'comision' | 'retencion de cargo' | string

// Orden canónico de las series por situación de revista en el front
// ('(sin dato)' agrupa las ocupaciones sin situacion_revista).
export const ORDEN_SITUACION_REVISTA = [
  'activo',
  'comision',
  'retencion de cargo',
  '(sin dato)',
] as const

// S6-5 — GET /api/v1/kpis/dotacion-historica
export interface KpiDotacionHistorica {
  carreras: { codigo: string; literal: string }[] // códigos de registro presentes en los datos
  situaciones: SituacionRevista[] // situaciones de revista presentes en los datos
  puntos: {
    fecha: string
    // codigo de registro -> { total, porSituacion }. OJO: `total` es un
    // count(DISTINCT cuil) aparte y NO es la suma de porSituacion — las series
    // por situación NO son disjuntas (una persona cuenta en cada estado donde
    // tiene ocupación vigente).
    porCarrera: Record<string, { total: number; porSituacion: Record<SituacionRevista, number> }>
  }[]
}

export type FiltroJefatura = 'todos' | 'solo' | 'sin'

// Filtros multivaluados del gráfico de evolución (OR dentro de cada dimensión,
// AND entre dimensiones). Puesto y especialidad son claves canónicas en
// MAYÚSCULAS; el front las muestra con capitalización legible.
export interface FiltrosDotacionEvolucion {
  siglas?: string[]
  // Ahora transporta CÓDIGOS de registro (codigos_registro.codigo), no nombres
  // de escalafón como antes. El front resuelve codigo→literal para mostrar.
  carreras?: string[]
  puestos?: string[]
  especialidades?: string[]
  // S25: grupo/especialidad "padre" (especialidades_puesto.grupo). Agrupa
  // sub-especialidades (ej. "Bioquímica Clínica" engloba todas sus variantes).
  // El combo solo aparece cuando hay grupos disponibles en la selección actual.
  gruposEspecialidad?: string[]
  jefatura?: FiltroJefatura
  mesDesde?: string
  mesHasta?: string
  // Situación de revista del perfil en edición (punto 2): acota QUÉ personas
  // entran en la reconstrucción del estado acumulado. Multivaluado; vacío/ausente
  // = todas.
  situaciones?: SituacionRevista[]
  // Uniones (OR): cada grupo es un AND de dimensiones; los grupos se combinan
  // con OR. Las dimensiones sueltas de arriba actúan como "grupo en edición".
  grupos?: GrupoDotacionEvolucion[]
  // Indicadores comparables (punto 3): cada uno es un perfil que se grafica como
  // una línea independiente. Cuando viene, el backend devuelve N series en
  // `KpiDotacionEvolucion.indicadores`.
  indicadores?: PerfilIndicadorEvolucion[]
}

// Un grupo de la unión del gráfico de evolución (+ labels solo presentación).
export interface GrupoDotacionEvolucion {
  siglas?: string[]
  // Ahora transporta CÓDIGOS de registro (codigos_registro.codigo), no nombres
  // de escalafón. El label de carrera se resuelve codigo→literal en el front.
  carreras?: string[]
  puestos?: string[]
  especialidades?: string[]
  gruposEspecialidad?: string[]
  // Situación de revista del grupo/indicador (punto 2): se agrega una sola vez
  // acá y el perfil de indicador la hereda. Vacío/ausente = todas.
  situaciones?: SituacionRevista[]
  labels?: string[]
}

// Perfil de un indicador comparable (punto 3): reutiliza EXACTAMENTE las
// dimensiones del grupo (incluida `situaciones?`) y agrega solo un `id` estable
// que genera el front para identidad/color de la serie.
export interface PerfilIndicadorEvolucion extends GrupoDotacionEvolucion {
  id?: string
}

// GET /api/v1/kpis/dotacion-evolucion/opciones
// Opciones FACETADAS: para cada dimensión, los valores válidos dado el resto de
// los filtros ya elegidos. Listas planas normalizadas.
export interface KpiDotacionEvolucionOpciones {
  siglas: string[]
  carreras: { codigo: string; literal: string }[]
  puestos: string[]
  especialidades: string[]
  // S25: grupos de especialidad disponibles dada la selección actual. Vacío si
  // ninguna especialidad del universo filtrado tiene grupo → el front oculta el
  // combo "Grupos".
  gruposEspecialidad: string[]
  meses: string[] // 'YYYY-MM' disponibles, para el rango temporal
}

// GET /api/v1/kpis/dotacion-evolucion
// Serie mensual de stock (foto reconstruida a fin de mes). Una sola línea =
// suma de todo lo seleccionado.
export interface KpiDotacionEvolucion {
  siglas: string[]
  carreras: string[]
  puestos: string[]
  especialidades: string[]
  jefatura: FiltroJefatura
  mesDesde: string | null
  mesHasta: string | null
  situaciones: SituacionRevista[] // situaciones de revista presentes en los datos
  puntos: {
    mes: string // 'YYYY-MM'
    // total = count(DISTINCT cuil) aparte; NO es la suma de porSituacion (series
    // no disjuntas). activosYComisionados = personas en estado activo o comisión.
    total: number
    porSituacion: Record<SituacionRevista, number>
    activosYComisionados: number
  }[]
  // Punto 3: presente cuando el request mandó `indicadores`. Cada elemento es
  // una serie comparable independiente; el front la grafica como una línea. En
  // ese modo `puntos`/`situaciones` de arriba vienen vacíos (el perfil "en
  // edición" no se grafica cuando hay indicadores fijados).
  indicadores?: SerieIndicadorEvolucion[]
}

// Una serie comparable (indicador) de la evolución: el perfil congelado por el
// usuario, con su identidad/etiqueta y su reconstrucción mensual completa (el
// front elige mostrar `total` por línea o el desglose por situación).
export interface SerieIndicadorEvolucion {
  id: string // id estable que mandó el front (identidad/color)
  label: string // etiqueta legible del perfil
  situaciones: SituacionRevista[] // situaciones presentes DENTRO de este indicador
  puntos: {
    mes: string // 'YYYY-MM'
    total: number
    porSituacion: Record<SituacionRevista, number>
    activosYComisionados: number
  }[]
}

// S6-6 — GET /api/v1/kpis/alertas
export interface KpiAlertas {
  concursosVencidos: {
    id: string
    cargoCodigo: string
    hospitalSigla: string
    subEstado: string | null
    fechaInscHasta: string | null
    diasVencido: number
  }[]
  bajasSinConcurso: {
    id: string
    cargoCodigo: string
    hospitalSigla: string
    fechaBaja: string | null
    diasSinConcurso: number
    personaApellidoNombre: string | null
  }[]
  /** Total de bajas sin concurso (la lista trae solo las más recientes). */
  bajasSinConcursoTotal?: number
}

// KPIs de bajas — GET /api/v1/kpis/bajas
export interface KpiBajas {
  bajasSinConcurso: number
  bajasSinCargo: number
  porEscalafon: { escalafon: string; total: number }[]
}

// -----------------------------------------------------------------------------
// FILTROS
// -----------------------------------------------------------------------------

export interface PersonaFilters {
  search?: string
  activo?: boolean
  // Ids de catálogo dim_*: hospitalId = dim_efectores.sigla, escalafonId = nombre del
  // escalafón (dim_carreras.escalafon), codigoRegistroId = dim_carreras.codigo_registro,
  // puestoCargoId = dim_tipos_cargos.id, especialidadPuestoId = dim_especialidades.id.
  hospitalId?: string
  escalafonId?: string
  // S25: código de registro puntual dentro del escalafón (ej. CPH → 22 ó 37).
  codigoRegistroId?: string
  // S21: modalidad del cargo (POF/POU) — cascada escalafón→modalidad→puesto.
  modalidad?: 'pof' | 'pou' | 'ambos'
  // S20-7: FK real al catálogo — ver GET /api/v1/puestos.
  puestoCargoId?: string
  especialidadPuestoId?: string
  idSial?: string
  // Solo personas con una ocupación vigente de jefatura (codigoJefaturas).
  soloJefes?: boolean
  // Solo personas activas con un cargo vigente ocupado (candidatos a jurado CEETPS).
  conCargoVigente?: boolean
  page?: number
  limit?: number
}

export interface CargoFilters {
  search?: string
  personaSearch?: string
  hospitalId?: string
  escalafonId?: string
  // S25: código de registro puntual dentro del escalafón (ej. CPH → 22 ó 37).
  codigoRegistroId?: string
  // S21: modalidad del cargo (POF/POU) — cascada escalafón→modalidad→puesto.
  modalidad?: 'pof' | 'pou' | 'ambos'
  // S20-7: FK real al catálogo — ver GET /api/v1/cargos/puestos.
  puestoCargoId?: string
  especialidadPuestoId?: string
  // S21: uniones (OR) de la cascada de catálogo — JSON array de grupos. Ver
  // cargos.service.
  grupos?: string
  estado?: EstadoCargo
  ocupado?: boolean
  // Filtro por el sub-estado persistido del cargo vigente (aditivo a `ocupado`).
  subEstado?: SubEstadoCargo
  // Solo cargos cuya ocupación vigente es de jefatura (codigoJefaturas).
  soloJefes?: boolean
  // Inverso de soloJefes: todos los cargos que NO son de jefatura.
  sinJefes?: boolean
  // Literal del puesto del cargo (texto canónico del catálogo). Match exacto
  // normalizado — usado por "Cobertura Dotación" (desplegable de puestos POU).
  literalPuesto?: string
  // Especialidad del cargo (catálogo o legacy). Match exacto normalizado —
  // cascada del puesto en "Cobertura Dotación".
  especialidad?: string
  // Situación de revista del ocupante vigente (estado de la persona en el
  // puesto). Catálogo normalizado minúscula sin tilde.
  situacionRevista?: 'activo' | 'comision' | 'retencion de cargo'
  page?: number
  limit?: number
}

// Export de /cargos: fila ya resuelta y FORMATEADA en el backend para el Excel
// de dos niveles de encabezado (ver GET /api/v1/cargos/export y
// downloadExcelConGrupos). Cada clave es una de las 9 columnas, como string
// listo para volcar a la celda (sin más transformación en el front).
export interface CargoExportRow {
  // Grupo 1 — INFORMACIÓN DE CARGOS (siempre, el cargo existe)
  codigo: string
  codigoRegistro: string
  regimen: string
  // Sigla del hospital/repartición del cargo (= cargo.hospital.sigla).
  sigla: string
  // Código y descripción de la repartición del CARGO (siempre).
  codigoReparticion: string
  reparticionCargo: string
  tipo: string
  estado: string
  situacion: string
  // Grupo 2 — INFORMACIÓN DE OCUPACIÓN DEL CARGO (solo si ocupado)
  literalPuesto: string
  // Código, descripción y sigla de la repartición del OCUPANTE. Vacías si el
  // cargo está vacante (coinciden con las del cargo cuando está ocupado).
  codigoReparticionOcupacion: string
  reparticion: string
  siglaOcupacion: string
  cuilOExpediente: string
  // ID SIAL Rol del ocupante (identificador natural del rol en el padrón).
  idSialRolOcupante: string
  situacionRevistaOcupante: string
  especialidadOcupante: string
}

export interface ConcursoFilters {
  hospitalId?: string
  tipoConcurso?: TipoConcurso
  estado?: string
  page?: number
  limit?: number
}

// S4-1: subEstado filtra contra el valor persistido; subEstado3 se recalcula
// en vivo en el backend al filtrar (ver SUB_ESTADO_3_SQL_PG) — depende de la
// fecha de hoy y puede desactualizarse solo con el paso del tiempo.
export interface ConcursoCphFilters {
  page?: number
  limit?: number
  hospitalId?: string
  // CSV de ids de hospital (efector) — filtro multi-sigla; un concurso matchea
  // si pertenece a alguno de los efectores pedidos (IN/OR). Tiene prioridad
  // sobre hospitalId single en el back.
  hospitalIds?: string
  estado?: EstadoConcursoCph
  subEstado?: string
  subEstado3?: string
  // Filtro por ETAPA del stepper (1..5). Filtra por sub_estado en el back
  // (ver mapeo en concursos-cph.service.ts). Reemplaza al dropdown que usaba
  // subEstado3 en el front; subEstado3 sigue existiendo para otros usos.
  etapa?: 1 | 2 | 3 | 4 | 5
  suspendido?: boolean
  search?: string
  conFaltantes?: boolean
  especialidad?: string
  puesto?: string
  // true = cargo de conducción (jefaturas/dirección), false = ejecución
  conduccion?: boolean
  origen?: 'baja' | 'ampliacion' | 'retencion' | 'cobertura'
  // CSV de ids de etiqueta — un concurso matchea si tiene al menos una.
  etiquetaIds?: string
  // Etapa 5: concursos con persona elegida del orden de mérito
  // (inscriptoReservadoId o personaDesignadaId).
  personaOm?: boolean
  // Etapa 5: concursos validados contra el padrón (flag validado).
  validado?: boolean
  // Ordenamiento por fecha: columna + dirección. DEFAULT en el back es
  // fecha_ee_concurso desc (más reciente primero), con NULLS LAST.
  ordenarPor?: 'fecha_ee_concurso' | 'fecha_baja'
  orden?: 'asc' | 'desc'
  // Filtros de rango por fecha (YYYY-MM-DD), independientes y combinables.
  fechaBajaDesde?: string
  fechaBajaHasta?: string
  fechaEeConcursoDesde?: string
  fechaEeConcursoHasta?: string
}

// ─── Etapa 5 CPH: estado de designación / validación contra el padrón ────────
export type EstadoValidacionDesignacion =
  | 'sin_persona' // el CUIL no está en el padrón todavía
  | 'esperando_padron' // está en el padrón pero sin rol que coincida
  | 'rol_no_coincide' // tiene rol(es) nuevos pero ninguno coincide en carrera+especialidad
  | 'validado' // tiene un id SIAL rol que coincide en carrera y especialidad

// Datos completos de la persona designada/reservada (todo lo que tengamos).
export interface PersonaDesignadaDetalle {
  id: string
  cuil: string
  apellidoNombre: string
  numeroDoc: string | null
  tipoDoc: string | null
  fechaNacimiento: string | null
  sexo: string | null
  // Derivada en runtime del cargo vigente (S21-5, ver nota en Persona).
  especialidadPrincipal: string | null
  especialidadCph: string | null
  telefono: string | null
  mailLaboral: string | null
  mailPersonal: string | null
  domicilio: string | null
  localidad: string | null
  provincia: string | null
  antiguedadDesde: string | null
  activo: boolean
}

// Resumen de una ocupación (cargo + rol) para mostrar cargo actual / último.
export interface OcupacionResumen {
  idSialRol: string
  cargoCodigo: string | null
  cargoIdSial: string
  literalPuesto: string | null
  escalafonId: string
  escalafonNombre: string | null
  // Especialidad resuelta del catálogo (especialidades_puesto.nombre) con
  // fallback al snapshot. El front debe preferir `especialidad`; `especialidadLegacy`
  // queda solo por compatibilidad/auditoría.
  especialidad: string | null
  especialidadLegacy: string | null
  situacionRevista: string | null // incluye 'Retencion de Cargo'
  fechaBloqueo: string | null // FASE 5: condición de bloqueo (reemplaza estado_persona muerto)
  cargoEstado: string // vigente | no_vigente | validacion_vacante
  hospitalSigla: string | null
  desde: string | null
  hasta: string | null // null = vigente
  carreraCoincide: boolean
  especialidadCoincide: boolean
}

export interface DesignacionEstado {
  fuente: 'persona_designada' | 'inscripto_reservado' | null
  cuil: string | null
  existeEnPadron: boolean
  // Datos del inscripto reservado del orden de mérito (Etapa 4). Están
  // disponibles aunque la persona todavía no figure en el padrón.
  inscripto: { apellido: string; nombre: string; cuil: string | null } | null
  persona: PersonaDesignadaDetalle | null
  ocupacionVigente: OcupacionResumen | null
  ultimaOcupacion: OcupacionResumen | null // última cerrada si no hay vigente
  concurso: {
    escalafonId: string | null
    escalafonNombre: string | null
    especialidadSolicitada: string | null
  }
  validacion: {
    estado: EstadoValidacionDesignacion
    idSialRolValidado: string | null
    mensaje: string
  }
}

// ─── Preview de validaciones al subir un padrón ──────────────────────────────
// Concursos CPH que quedarían validados al aprobar+vincular los diffs "nuevo".
export interface ValidacionPreviewItem {
  diffId: string
  idSialRol: string
  idSial: string | null
  cuil: string
  concursoCphId: string
  concursoCodigo: string | null
  personaNombre: string
  especialidadDiff: string | null
  especialidadConcurso: string | null
  carreraCoincide: boolean
  especialidadCoincide: boolean
  // Sugerido para validar: coincide carrera Y especialidad.
  validable: boolean
  yaValidado: boolean
}

export interface ValidacionesPreview {
  resumen: { total: number; validables: number }
  detalle: ValidacionPreviewItem[]
}

export interface ConcursoCeetpsFilters {
  page?: number
  limit?: number
  hospitalId?: string
  escalafonId?: string
  estado?: EstadoConcursoCeetps
  subEstado?: string
  fechaCaratulacionDesde?: string
  fechaCaratulacionHasta?: string
  fechaAutorizacionDesde?: string
  fechaAutorizacionHasta?: string
  fechaIfacsDesde?: string
  fechaIfacsHasta?: string
  fechaInsalDesde?: string
  fechaInsalHasta?: string
  search?: string
}

// ─── Bandeja mixta de concursos (CPH + CEETPS) — /cargos/concurso ───────────
// Fila unificada que lee del Concurso base y trae las columnas COMUNES a ambos
// tipos. El discriminador `tipo` dice de qué extensión salió el estado/subEstado
// (concursoCph vs concursoCeetps). Es la gestión del INICIO de todos los
// concursos; NO reemplaza las pantallas /concursos/cph ni /concursos/ceetps.
export interface ConcursoBandejaItem {
  // id del Concurso base (no de la extensión)
  id: string
  tipo: TipoConcurso // 'cph' | 'ceetps' (discriminador de la bandeja)
  hospitalId: string
  hospitalSigla: string | null
  // Carrera/Puesto: literalPuesto del cargo (snapshot) con fallback al puesto
  // solicitado de la extensión.
  puesto: string | null
  especialidad: string | null
  // Estado + sub-estado de la extensión que corresponda al tipo. Se exponen
  // como string para que la tabla mixta los muestre sin ramificar por tipo.
  estado: string | null
  subEstado: string | null
  motivoConcurso: string | null
  // Último movimiento: updatedAt de la extensión (fallback a createdAt del base).
  ultimoMovimiento: string
  createdAt: string
}

export interface ConcursoBandejaFilters {
  page?: number
  limit?: number
  hospitalId?: string
  // Filtro por tipo: 'cph' | 'ceetps'. Omitido = ambos (todos).
  tipo?: TipoConcurso
  // Estado textual de la extensión (string, común a ambos tipos).
  estado?: string
  // Motivo tipificado del inicio del concurso (MotivoConcurso del Concurso base).
  motivo?: string
  search?: string
}

export interface BajaFilters {
  page?: number
  limit?: number
  hospitalId?: string
  estado?: EstadoBaja
  search?: string
}

// S13 — POST /api/v1/solicitudes-alta
export interface CreateSolicitudAltaRequest {
  hospitalId: string
  escalafonId: string
  codigoRegistroId?: string
  // S20-11: el combobox manda el id del catálogo, no el string mostrado.
  puestoCargoId: string
  especialidadPuestoId?: string
  agrupador?: string
  unificadorPuesto?: string
  regimen?: string
  expediente?: string
  desde?: string
  cantidad?: number
  etiqueta?: string
  esTransferencia?: boolean
  bajaOrigenId?: string
}

// POST /api/v1/solicitudes-alta/batch — envío a aprobación de un LOTE.
// Los "Cargos pendientes" se mandan en UNA request (una transacción) en vez de
// N requests separadas que se pasan del timeout contra Neon.
export interface CreateSolicitudesAltaBatchRequest {
  items: CreateSolicitudAltaRequest[]
}

// S13 — POST /api/v1/autorizaciones/:id/aprobar|rechazar
export interface ResolverAutorizacionRequest {
  observaciones?: string
}

// S5-10 — POST /api/v1/cargos (Alta de Cargo manual)
export interface CreateCargoRequest {
  hospitalId: string
  escalafonId: string
  codigoRegistroId?: string
  literalPuesto: string
  especialidad?: string
  agrupador?: string
  unificadorPuesto?: string
  regimen?: string
  expediente?: string
  desde?: string
  cantidad?: number
  forzar?: boolean
}

// S5-4 — POST /api/v1/bajas
export interface CreateBajaRequest {
  cargoId: string
  hospitalId: string
  personaId?: string
  fechaBaja: string
  tipoBaja?: string
  motivo?: string
  tipificadorOrigen?: string
  generaConcurso?: boolean
  // Cuando generaConcurso = false: destino del cargo
  destinoCargo?: 'vigente_vacante' | 'no_vigente'
  especialidad?: string | null
  observaciones?: string
}

// S5-1 — PATCH /api/v1/concursos-ceetps/:id. `estado` queda afuera — lo
// calcula el backend (calcEstadoCeetps), no es editable por el cliente.
export interface PatchConcursoCeetpsRequest {
  // ── Proceso previo ────────────────────────────────────────────────────────
  expedienteConcurso?: string | null
  ifAutorizacion?: string | null
  fechaCaratulacion?: string | null
  fechaAutorizacion?: string | null
  tipificadorOrigen?: string | null
  // ── Puesto solicitado ─────────────────────────────────────────────────────
  // S20-10: el combobox manda el id del catálogo — puestoSolicitado (texto)
  // se sigue aceptando por compatibilidad/auditoría pero deja de ser la
  // fuente de verdad.
  puestoCargoSolicitadoId?: string | null
  puestoSolicitado?: string | null
  dispoLlamado?: string | null
  tipoGestion?: 'centralizado' | 'descentralizado' | null
  // ── Carga horaria / apertura ──────────────────────────────────────────────
  cargaHoraria?: number | null
  apertura2x18?: boolean
  informeApertura?: string | null
  expedienteConcurso2?: string | null
  // ── Cambio de especialidad ────────────────────────────────────────────────
  cambioEspecialidad?: boolean
  docCambioEspecialidad?: string | null
  // ── IFACS / INSAL ─────────────────────────────────────────────────────────
  cantidadCargos?: number
  fechaIfacs?: string | null
  fechaInsal?: string | null
  // ── Designación ───────────────────────────────────────────────────────────
  expedienteDesignacion?: string | null
  dispoDesignacion?: string | null
  resolucionDesignacion?: string | null
  puestoDesignado?: string | null
  estadoApto?: string | null
  numeroAptoMedico?: string | null
  fechaProyectoDispo?: string | null
  altaSial?: boolean | null
  codigoSial?: string | null
  // personaDesignadaId NO va en PATCH — usar POST /:id/designar
  // ── Observaciones ─────────────────────────────────────────────────────────
  observaciones?: string | null
}

// -----------------------------------------------------------------------------
// SPRINT 3 — Detalle de persona/cargo
// -----------------------------------------------------------------------------

// Devuelto por GET /api/v1/personas/:id — cada Ocupacion trae `cargo`
// expandido (y a su vez `cargo.hospital`/`cargo.escalafon`).
//
// Nota: `Persona` (arriba) refleja lo que devuelve GET /api/v1/personas
// (listPersonasService) — un SELECT explícito de columnas, más liviano para
// paginar 45k+ filas, que deliberadamente NO trae los campos de contacto/
// domicilio (S2-17). El detalle sí usa `prisma.persona.findUnique` sin
// `select`, así que trae el modelo completo — de ahí que estos campos vivan
// acá y no en `Persona`.
// S8C-2: entrada del historial de padrón de una persona
export interface PadronHistoricoItem {
  id: string
  fechaAsignada: string
  idSialRol: string
  escalafon: string | null
  hospitalSigla: string | null
  literalPuesto: string | null
  especialidad: string | null
  agrupador: string | null
  situacionRevista: string | null
  estadoPersona: string | null
  snapshot: { id: string; fechaAsignada: string; filename: string }
}

export interface PersonaDetail extends Persona {
  telefono: string | null
  mailPersonal: string | null
  mailLaboral: string | null
  domicilio: string | null
  localidad: string | null
  provincia: string | null
  antiguedadDesde: string | null
  ocupaciones: OcupacionConCargo[]
  padronHistorico: PadronHistoricoItem[]
  concursosCphDesignado: (Pick<
    ConcursoCph,
    | 'id'
    | 'estado'
    | 'subEstado'
    | 'resolucionDesignacion'
    | 'fechaResolucion'
    | 'cargoSial'
    | 'createdAt'
  > & {
    cargo: Pick<Cargo, 'id' | 'codigo' | 'literalPuesto'>
    hospital: Pick<Hospital, 'id' | 'sigla' | 'nombre'>
    concurso: { id: string; etapa?: number | null; fechaVacante: string }
  })[]
  // Concursos CEETPS donde fue designada (dim_concurso_ceetps.designado_ref_cuil).
  // Mismo shape que `concursosCphDesignado`; `fechaResolucion` viene null (CEETPS no la guarda).
  concursosCeetpsDesignado?: PersonaDetail['concursosCphDesignado']
}

// Devuelto por GET /api/v1/cargos/:id — `hospital`/`escalafon`/`codigoRegistro`
// siempre expandidos; `ocupacionActual` es la Ocupacion vigente (hasta IS NULL)
// con `persona` expandida, o null si el cargo está vacante.
export interface CargoDetail extends Cargo {
  // O-31: código del mismo cargo en dim_cargos (el que usa la cadena de retención).
  codigoCargoDim: string | null
  hospital: Hospital
  escalafon: Escalafon
  codigoRegistro: CodigoRegistro | null
  ocupacionActual: (Ocupacion & { persona: Persona }) | null
  historial: (Ocupacion & { persona: Persona })[]
  cargoActivo: (Ocupacion & { cargo: Cargo & { hospital: Hospital; escalafon: Escalafon } }) | null
  // Área programática: solo presente si el cargo está asignado a un CeSAC
  // (Atención Primaria). null en la mayoría de los cargos.
  cesac: { id: string; numero: number; areaProgramatica: { id: string; nombre: string } } | null
  // S8C-1: concursos asociados al cargo
  concursosCph: (ConcursoCph & {
    concurso: Concurso
    personaDesignada: Pick<Persona, 'id' | 'apellidoNombre' | 'cuil'> | null
  })[]
  concursosCeetps: (ConcursoCeetps & {
    concurso: Concurso
    escalafon: Escalafon
    personaDesignada: Pick<Persona, 'id' | 'apellidoNombre' | 'cuil'> | null
  })[]
  // S18-1: cargos remplazantes directos (R/TTR) generados sobre este cargo
  remplazantes?: Pick<Cargo, 'id' | 'codigo' | 'literalPuesto' | 'tipoOrigen' | 'estado'>[]
}

// PS16D — POST /api/v1/concursos-cph/:id/declarar-desierto
export interface DeclararDesiertoRequest {
  dispoDesierta: string
  fechaDispoDesierta: string
  sorteoJurado?: string | null
  disposicion?: string | null
  fechaInscDesde?: string | null
  fechaInscHasta?: string | null
  fechaExamen?: string | null
  fechaOrdenMerito?: string | null
  qInscriptos?: number | null
  eeDesignacion?: string | null
  cargaDocumentacion?: boolean | null
  fechaAptoMedico?: string | null
  fechaIte?: string | null
  proyectoResolucion?: boolean | null
  resoALaFirma?: boolean | null
  resolucionDesignacion?: string | null
  fechaResolucion?: string | null
  cargoSial?: string | null
  observaciones?: string | null
}

// Etapa 2 — Sorteo de jurado CPH.
// POST /api/v1/concursos-cph/:id/generar-sorteo
export interface GenerarSorteoJuradoRequest {
  cantTitulares?: number
  cantSuplentes?: number
  antiguedadMinimaAnios?: number
  // Hasta 2 especialidades extra que también cuentan como "cumple
  // especialidad" al priorizar candidatos, además de la especialidad propia
  // del concurso — amplía el pool de jurados elegibles por especialidad.
  especialidadesAdicionales?: string[]
  // Expediente que respalda las especialidades adicionales — obligatorio si
  // especialidadesAdicionales tiene al menos una.
  expedienteEspecialidades?: string
  semilla?: string
  observaciones?: string
}

export type RolJurado = 'titular' | 'suplente'
export type AmbitoJurado = 'hospital' | 'sistema' | 'mixto'

export interface MiembroJuradoSorteado {
  id: string
  sorteoJuradoId: string
  personaId: string
  rol: RolJurado
  orden: number
  apellidoNombre: string
  cuil: string
  hospitalId: string | null
  hospitalNombre: string | null
  puesto: string | null
  reparticion: string | null
  especialidad: string | null
  ambito: 'hospital' | 'sistema'
  reglaAplicada: number | null
  cumpleEspecialidad: boolean
  esConduccion: boolean
  antiguedadAnios: number | null
  createdAt: string
}

// Snapshot de criterios usados, guardado en el acta (SorteoJurado.criterios).
export interface CriteriosSorteoJurado {
  cantTitulares: number
  cantSuplentes: number
  antiguedadMinimaAnios: number
  escalafonId: string
  escalafonNombre: string | null
  hospitalId: string
  hospitalNombre: string | null
  especialidadConcurso: string | null
  // Especialidades extra que también cuentan como "cumple especialidad" +
  // expediente que las respalda (obligatorio si hay al menos una).
  especialidadesAdicionales?: string[]
  expedienteEspecialidades?: string | null
  // Tipo de gestión del concurso al momento de sortear (centralizado =
  // regla única en toda la base; descentralizado = cascada por modalidad).
  // Ausente en actas generadas antes de esta distinción: tratar como
  // 'descentralizado'.
  tipoGestion?: 'centralizado' | 'descentralizado' | null
  // Modalidad del cargo a concursar (guardia = POU, planta = POF) — define
  // qué set de reglas se aplicó en un concurso descentralizado (ver
  // sorteoJurado.service.ts). `null` si el concurso es centralizado (no
  // aplica distinción POF/POU ahí). Ausente en actas generadas antes de
  // esta distinción: tratar como 'pof'.
  modalidadConcurso?: 'pou' | 'pof' | null
  totalCandidatos: number
  candidatosMismoHospital: number
  // Cascada de reglas: hasta qué regla se bajó (1|2|3 en POF, 1|2|3|4 en POU)
  // y cuántos candidatos por regla.
  reglaUsada?: number
  candidatosPorRegla?: Record<number, number>
}

export interface SorteoJurado {
  id: string
  concursoCphId: string
  fechaSorteo: string
  semilla: string
  criterios: CriteriosSorteoJurado
  ambito: AmbitoJurado
  observaciones: string | null
  confirmado: boolean
  confirmadoAt: string | null
  confirmadoPorId: string | null
  generadoPorId: string | null
  createdAt: string
  miembros: MiembroJuradoSorteado[]
}

// Jurado confirmado vigente (reutilizable) — SorteoJurado + fecha de
// vencimiento (fechaSorteo + 6 meses) + datos del concurso de origen.
export interface JuradoVigente extends SorteoJurado {
  fechaVencimiento: string
  // true si el sorteo está dentro de los 6 meses de vigencia (reutilizable).
  vigente: boolean
  concursoCph?: {
    id: string
    especialidadSolicitada: string | null
    concurso?: {
      cargo?: {
        codigo: string | null
        literalPuesto: string | null
        especialidadLegacy: string | null
        escalafonId: string
        hospital?: { sigla: string | null; nombre: string | null } | null
      } | null
    } | null
  } | null
}

// Integrante de una orden de mérito (documento reutilizable).
export interface OrdenMeritoIntegrante {
  id: string
  ordenMeritoId: string
  personaId: string | null
  cuil: string
  apellidoNombre: string
  especialidad: string | null
  posicion: number
  designado: boolean
  concursoCphDesignadoId: string | null
  anulado: boolean
  motivoAnulado: string | null
  createdAt: string
}

// Orden de mérito vigente (reutilizable) con sus integrantes y el concurso
// de origen. `disponibles` = integrantes ni designados ni anulados.
export interface OrdenMeritoVigente {
  id: string
  concursoCphId: string
  especialidad: string
  puesto: string | null
  expediente: string | null
  fechaPublicacion: string
  fechaVencimiento: string
  fechaProrroga: string | null
  estado: 'vigente' | 'prorrogada' | 'vencida'
  observaciones: string | null
  disponibles: number
  integrantes: OrdenMeritoIntegrante[]
  concursoCph?: {
    id: string
    especialidadSolicitada: string | null
    concurso?: {
      cargo?: {
        codigo: string | null
        literalPuesto: string | null
        especialidadLegacy: string | null
        escalafonId: string
        hospital?: { sigla: string | null; nombre: string | null } | null
      } | null
    } | null
  } | null
}

// Candidato de OM reservado para un concurso (Etapa 4) + disponibles restantes.
export interface CandidatoOmReservado {
  integrante: OrdenMeritoIntegrante & { ordenMerito: OrdenMeritoVigente | Record<string, unknown> }
  disponiblesRestantes: number
}

// Etapa 3 — Inscriptos al concurso CPH.
export interface InscriptoConcurso {
  id: string
  concursoCphId: string
  apellido: string
  nombre: string
  dni: string | null
  cuil: string | null
  sexo: string | null
  fechaNacimiento: string | null
  nacionalidad: string | null
  telefono: string | null
  email: string | null
  titulo: string | null
  matricula: string | null
  especialidad: string | null
  presentoExamen: boolean
  // Nota del examen (0-10) — fuente del orden de mérito, calculado y
  // persistido desde el frontend cada vez que cambia (ver ConcursoCphWizard).
  nota: number | null
  ordenMerito: number | null
  observaciones: string | null
  createdAt: string
  updatedAt: string
}

// POST/PATCH /api/v1/concursos-cph/:id/inscriptos
export interface InscriptoRequest {
  apellido: string
  nombre: string
  dni?: string | null
  cuil?: string | null
  sexo?: string | null
  fechaNacimiento?: string | null
  nacionalidad?: string | null
  telefono?: string | null
  email?: string | null
  titulo?: string | null
  matricula?: string | null
  especialidad?: string | null
  presentoExamen?: boolean
  nota?: number | null
  ordenMerito?: number | null
  observaciones?: string | null
}

// Resultado de POST /api/v1/concursos-cph/:id/inscriptos/importar
export interface ImportarInscriptosResult {
  creados: number
  ignorados: number
  total: number
}

// S16 — POST /api/v1/concursos-cph/:id/designar y /concursos-ceetps/:id/designar
export interface DesignarConcursoRequest {
  personaId: string
  personaDesignadaId?: string
  fechaDesde?: string | null
  idSialRol?: string | null
  resolucionDesignacion?: string | null
  fechaResolucion?: string | null
  cargoSial?: string | null
  observaciones?: string | null
}

// POST /api/v1/concursos-cph/:id/asignar-designado — vincula el designado SIN
// ocupar el cargo. Dos formas:
//  (1) `{ personaId }`: vincular una Persona real ya en la BD (caso histórico:
//      finalizado sin persona vinculada).
//  (2) `{ refCuil, refNombre, idSialRol? }`: carga manual por referencia cuando
//      el designado NO está en la BD. No crea Persona; sólo guarda la referencia.
//      idSialRol opcional (match directo contra el padrón si el operador lo conoce).
export type AsignarDesignadoCphRequest =
  | { personaId: string }
  | { refCuil: string; refNombre: string; idSialRol?: string }

// ---- SPRINT 18 — Retención de cargos ----

export const TipoOrigen = {
  R: 'R', // remplazante de ejecución
  TTR: 'TTR', // remplazante de conducción (Titular Transitorio por Reemplazo)
} as const
export type TipoOrigen = (typeof TipoOrigen)[keyof typeof TipoOrigen] | null

// Nodo de una cadena de retención — distinto de `NodoCadena` (useCadenaMando.ts,
// feature no relacionada de "cadena de mando"/jerarquía org).
export interface NodoCadenaRetencion {
  codigoCargo: string
  codigo: string | null
  literalPuesto: string | null
  tipoOrigen: TipoOrigen
  estado: EstadoCargo
  estaOcupado: boolean
  ocupanteNombre?: string
  ocupanteCuil?: string
  periodoDesde?: string | null
  periodoHasta?: string | null
  cargoRetenidoCodigo?: string | null
}

// Devuelto por GET /api/v1/retenciones/cadena/:codigoCargo
export interface CadenaRetencion {
  cargoBaseCodigo: string
  nodos: NodoCadenaRetencion[] // ordenados base → más reciente
}

// POST /api/v1/retenciones
export interface RegistrarRetencionRequest {
  codigoCargo: string
  srDocRespaldo: string
  srComentario?: string
  periodoDesde?: string
  periodoHasta?: string
}

// POST /api/v1/retenciones/titular-cesa
export interface TitularCesaRequest {
  codigoCargo: string
  ocupanteCuil: string
  docRespaldo: string
}

// Cargo dentro de un candidato de GET /api/v1/retenciones/validacion — forma
// distinta a NodoCadenaRetencion (no viene de una cadena, viene de las
// ocupaciones activas simultáneas de una persona)
export interface CargoValidacionRetencion {
  codigoCargo: string
  codigo: string | null
  literalPuesto: string | null
  tipoOrigen: TipoOrigen
  estado: EstadoCargo
  hospital: { sigla: string; nombre: string }
  escalafon: { nombre: string }
  situacionRevista: string | null
  // D5: por qué la regla R-01 rechazaría retener este cargo; null si se puede.
  motivoBloqueo: string | null
}

// GET /api/v1/retenciones/validacion — personas con 2+ cargos activos
// simultáneos sin que ninguno esté formalizado como retención ni comisión
export interface CandidatoRetencion {
  persona: Pick<Persona, 'id' | 'apellidoNombre' | 'cuil'>
  cargos: CargoValidacionRetencion[]
}

// GET /api/v1/retenciones/retenidos — cargos ya retenidos
// (situacionRevista = 'Retencion de Cargo'), con su remplazante R/TTR si existe.
// Agrupado por PERSONA: una persona puede retener más de un cargo.
export interface CargoRetenidoItem {
  persona: Pick<Persona, 'id' | 'apellidoNombre' | 'cuil'>
  // Cargos que esta persona retiene (situacionRevista = 'Retencion de Cargo').
  retenidos: {
    ocupacionId: string
    codigoCargo: string
    codigo: string | null
    literalPuesto: string | null
    tipoOrigen: TipoOrigen
    hospitalSigla: string
    escalafon: string
    srDocRespaldo: string | null
  }[]
  // Cargo(s) que la persona ejerce actualmente (ocupaciones activas no
  // retenidas), con su vencimiento (venceEl) si lo tienen (solo TTR vencen).
  cargosActuales: {
    codigoCargo: string
    codigo: string | null
    literalPuesto: string | null
    tipoOrigen: TipoOrigen
    situacionRevista: string | null
    hospitalSigla: string
    escalafon: string
    // true si es jefatura/conducción — su vencimiento es inicio + 4 años.
    esConduccion: boolean
    venceEl: string | null
  }[]
}

// ─── Sprint 19 — Vencimientos, renovación y comisión ────────────────────────

export type UrgenciaVencimiento = 'ok' | 'aviso' | 'recordatorio' | 'critico' | 'vencido'

// Fila de la vista de vencimientos de conducción (frontend arma la urgencia a
// partir de diasRestantes; el backend puede enviarla ya calculada).
export interface VencimientoCargo {
  codigoCargo: string
  codigo: string | null
  literalPuesto: string | null
  hospitalSigla: string
  ocupanteNombre?: string
  ocupanteCuil?: string
  periodoHasta: string
  diasRestantes: number
  urgencia: UrgenciaVencimiento
  periodoRenovado: boolean
}

// PATCH /api/v1/retenciones/:codigoCargo/renovar
export interface RenovarPeriodoRequest {
  periodoHasta: string // 'YYYY-MM-DD'
  docRespaldo: string // acto administrativo que respalda la renovación
}


// ─── Jornada de sorteos CPH ─────────────────────────────────────────────────

// Concurso candidato/agendado para una jornada (en sub-estado B-SORTEO JUR).
export interface CandidatoSorteo {
  id: string
  subEstado: string | null
  cargoCodigo: string | null
  literalPuesto: string | null
  especialidadSolicitada: string | null
  eeConcurso: string | null // número de expediente del concurso
  hospitalSigla: string | null
  hospitalNombre: string | null
  etiquetas: { id: string; nombre: string }[]
  // Avance del sorteo de jurado de este concurso dentro de la jornada.
  avanceSorteo: 'pendiente' | 'sorteado' | 'confirmado'
  // Categoría del cargo (derivada en backend) para agrupar/filtrar la jornada.
  tipoCargo: 'conduccion' | 'ejecucion'
  modalidad: 'pou' | 'pof' // guardia (POU) vs planta (POF)
  esMedico: boolean // escalafón médico/CPH vs no médico
}

// GET /api/v1/jornadas-sorteo — fila del listado
export interface JornadaSorteoResumen {
  id: string
  fecha: string // 'YYYY-MM-DD'
  titulo: string | null
  estado: string
  cantidadConcursos: number
}

// GET /api/v1/jornadas-sorteo/:id — detalle
export interface JornadaSorteoDetalle {
  id: string
  fecha: string
  titulo: string | null
  estado: string
  observaciones: string | null
  concursos: CandidatoSorteo[]
}

// POST /api/v1/jornadas-sorteo
export interface CrearJornadaRequest {
  fecha: string // 'YYYY-MM-DD'
  titulo?: string
  observaciones?: string
  concursoCphIds: string[]
}

// ─── Indicadores de cargos (Reportes) ────────────────────────────────────────
// GET /api/v1/kpis/cargos-indicadores — tablas de cantidad de cargos por carrera
// y estado, mes actual vs mes anterior (solo lectura). Los cargos NO VIGENTES no
// suman al total ni son columna: el total es "a gestionar" (validación + vigente)
// y los pasajes a no vigente se informan aparte (`pasaronNoVigente`, fuera de toda suma).
export type CargosIndicadoresColumnaId =
  | 'total' // total a gestionar
  | 'validacion'
  | 'vigente'
  | 'ocupado'
  | 'ocupado_activo'
  | 'ocupado_comision'
  | 'ocupado_retencion'
  | 'ocupado_otra'
  | 'vacante'
  | 'concurso'
  | 'personas_ref' // informativa (kpis_dotacion_snapshot); no entra en sumas

export type CargosIndicadoresTendencia = 'sube' | 'baja' | 'igual'

export interface CargosIndicadoresCelda {
  actual: number | null // null = n/d (período no disponible o referencia sin dato)
  actualAprox: number // cargos inferidos dentro de `actual`
  anterior: number | null // null = n/d
  anteriorAprox: number
  variacionAbs: number | null // actual - anterior; null si alguno es n/d
  variacionPct: number | null // 2 decimales; null si hay n/d o anterior = 0 con actual > 0; 0 si ambos son 0
  tendencia: CargosIndicadoresTendencia | null // signo de variacionAbs; null si variacionAbs es null
}

export interface CargosIndicadoresFila {
  carreraId: string | null // null = "(sin código)" y también la fila Total
  codigo: string // '(sin codigo)' si no tiene; 'Total' en la fila total
  literal: string | null
  etiqueta: string // `${codigo} — ${literal}`, o el código solo
  celdas: Record<CargosIndicadoresColumnaId, CargosIndicadoresCelda>
  // Cargos que pasaron a no vigente DENTRO del período (informativo, FUERA del total).
  // actualAprox/anteriorAprox = cuántos tienen fecha de pasaje inferida (~). null = n/d.
  pasaronNoVigente: CargosIndicadoresCelda
}

export interface CargosIndicadoresColumnaMeta {
  id: CargosIndicadoresColumnaId
  etiqueta: string
  destacada: boolean // columna "padre" de la tabla (se muestra en negrita)
  nota: string | null // tooltip
}

export interface CargosIndicadoresTablaMeta {
  id: 'estado' | 'vigente' | 'ocupado'
  titulo: string
  nota: string | null
  columnas: CargosIndicadoresColumnaMeta[] // ya filtradas por visibilidad (decide la API)
}

export interface CargosIndicadoresPeriodo {
  mes: string // 'YYYY-MM'
  desde: string // 'YYYY-MM-01': inicio de la ventana de pasajes a no vigente
  fechaCorte: string // 'YYYY-MM-DD' (fin de la ventana)
  modo: 'vivo' | 'reconstruido'
  disponible: boolean
  motivoNoDisponible: string | null
}

export interface CargosIndicadores {
  actual: CargosIndicadoresPeriodo
  anterior: CargosIndicadoresPeriodo
  tablas: CargosIndicadoresTablaMeta[]
  filas: CargosIndicadoresFila[] // por carrera; código numérico asc, texto después, "(sin código)" al final
  total: CargosIndicadoresFila
  referenciaPersonas: { actualFecha: string | null; anteriorFecha: string | null }
  conciliacion: { ok: boolean; totalActual: number | null; totalAnterior: number | null } // totales A GESTIONAR
  // Cargos hoy no vigentes cuya fecha de pasaje no se puede determinar: no entran en ningún período.
  noVigenteSinFecha: number | null
}

// -----------------------------------------------------------------------------
// CARRERAS GESTIONADAS (escalafones que pueden producir concurso)
// -----------------------------------------------------------------------------
// Clave = `escalafones.codigo` en BD (el número que el selector muestra como
// "87 — Nueva Carrera Enfermería"); valor = código de registro (`codigos_registro.codigo`)
// con el que se da de alta el cargo. El TIPO (CPH/CEETPS) NO se define acá: lo
// decide `tipoConcursoDeCargo` (api) a partir del CR. El 83 solo concursa si el
// puesto es del Anexo II (también lo resuelve `tipoConcursoDeCargo`).
// El 22 es un duplicado histórico del 37 (CPH) y se guarda como 37.
// DOS ESTADOS DE BASE (ambos soportados): la base actual de producción tiene el escalafón CPH con
// `escalafones.codigo = '22'` y nombre "Nueva Carrera Prof. Hosp"; la base nueva (sync-cargos-msgc, Fase 2)
// lo tiene con código '37' y nombre "Nueva Carrera Profesional Hospitalaria". Por eso están las dos claves
// ('22' y '37'); el '22' se puede retirar cuando la base nueva esté en producción.
export const CR_POR_CODIGO_ESCALAFON_GESTIONADO: Readonly<Record<string, string>> = {
  '37': '37',
  '22': '37',
  '23': '23',
  '83': '83',
  '85': '85',
  '87': '87',
}

/** Códigos de escalafón de las carreras que gestionamos (selector Carrera de /cargos/alta). */
export const CODIGOS_ESCALAFON_GESTIONADOS: readonly string[] = Object.keys(CR_POR_CODIGO_ESCALAFON_GESTIONADO)

/** Nombre del escalafón CPH en la base ACTUAL de producción (código '22'). */
export const NOMBRE_ESCALAFON_CPH_ACTUAL = 'Nueva Carrera Prof. Hosp'
/** Nombre del escalafón CPH en la base NUEVA (código '37'; es el literal del Excel MSGC). */
export const NOMBRE_ESCALAFON_CPH_NUEVO = 'Nueva Carrera Profesional Hospitalaria'
/** Los dos nombres que puede tener el escalafón CPH según el estado de la base. */
export const NOMBRES_ESCALAFON_CPH: readonly string[] = [NOMBRE_ESCALAFON_CPH_ACTUAL, NOMBRE_ESCALAFON_CPH_NUEVO]

function claveNombreEscalafon(nombre: string | null | undefined): string {
  return (nombre ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')
}

/** ¿El nombre es alguno de los dos nombres del escalafón CPH? (sin distinguir mayúsculas ni tildes). */
export function esNombreEscalafonCph(nombre: string | null | undefined): boolean {
  const k = claveNombreEscalafon(nombre)
  return k !== '' && NOMBRES_ESCALAFON_CPH.some((n) => claveNombreEscalafon(n) === k)
}

/**
 * ¿Es el escalafón de la Carrera Profesional Hospitalaria? Funciona con la base actual (código '22' /
 * nombre viejo) y con la nueva (código '37' / nombre nuevo): alcanza con que coincida el código o el nombre.
 */
export function esEscalafonCph(e: { codigo?: string | null; nombre?: string | null }): boolean {
  const c = (e.codigo ?? '').trim()
  return c === '22' || c === '37' || esNombreEscalafonCph(e.nombre)
}

/** Nombres equivalentes de un escalafón: para el CPH, los dos nombres; para cualquier otro, solo el recibido. */
export function nombresEscalafonEquivalentes(nombre: string): string[] {
  return esNombreEscalafonCph(nombre) ? [...NOMBRES_ESCALAFON_CPH] : [nombre]
}

// Documento de origen del concurso (función pura compartida API/Web)

// Documento de origen de un concurso (Etapa 1 de los wizards).
//
// Función pura: según el motivo que originó el concurso decide la etiqueta y de
// qué dato sale el documento. NO modifica eeBaja (el cálculo de estado/sub-estado
// sigue usando eeBaja/eeConcurso tal cual).
//
//  - nuevo_cargo  → documento de la CREACIÓN del cargo: el expediente (o decreto,
//    se guarda en el mismo campo) con el que se dio el alta. El concurso
//    automático del Paso 3 lo hereda en concurso.expediente; si no está, se usa
//    cargo.expediente (misma fuente: SolicitudAlta.expediente).
//  - resto        → expediente de la baja (eeBaja), igual que antes.

export type TipoDocumentoOrigen = 'baja' | 'creacion' | 'otro'
export type FuenteDocumentoOrigen =
  | 'concurso.expediente'
  | 'cargo.expediente'
  | 'decreto'
  | 'eeBaja'
  | 'sin_dato'

export interface DocumentoOrigenInput {
  motivoConcurso?: string | null
  /** Expediente de baja ya resuelto (cphData.eeBaja ?? baja.eeBaja). */
  eeBaja?: string | null
  /** concurso.expediente (heredado del alta en el Paso 3). */
  expedienteConcurso?: string | null
  /** cargo.expediente (expediente o decreto del alta). */
  expedienteCargo?: string | null
}

export interface DocumentoOrigen {
  tipo: TipoDocumentoOrigen
  etiqueta: string
  valor: string
  fuente: FuenteDocumentoOrigen
  /** true si es un cargo nuevo (cambia título/subtítulo y oculta campos de baja). */
  esCreacion: boolean
}

// ─── Distribución de cargos por escalafón y sub_estado (Reportes) ───────────
// GET /api/v1/kpis/distribucion-cargos
export interface FilaDistribucionCargos {
  escalafon: string
  ocupado: number
  vacante: number
  concurso: number
  validacion_vacante: number
  total: number
}

export interface DistribucionCargos {
  filas: FilaDistribucionCargos[]
  totales: FilaDistribucionCargos
}

const limpio = (s: string | null | undefined): string => (s ?? '').trim()

// El alta guarda "expediente o decreto" en un único campo (ej. "DEC-541/MSGC/26").
const esDecreto = (s: string): boolean => /^\s*(dec(reto)?\b|dec[-\s.\d])/i.test(s)

export function documentoOrigenDeConcurso(input: DocumentoOrigenInput): DocumentoOrigen {
  if (input.motivoConcurso === 'nuevo_cargo') {
    const delConcurso = limpio(input.expedienteConcurso)
    const delCargo = limpio(input.expedienteCargo)
    const valor = delConcurso || delCargo
    const fuente: FuenteDocumentoOrigen = !valor
      ? 'sin_dato'
      : esDecreto(valor)
        ? 'decreto'
        : delConcurso
          ? 'concurso.expediente'
          : 'cargo.expediente'
    return {
      tipo: 'creacion',
      etiqueta: 'Documento de origen (Creación)',
      valor,
      fuente,
      esCreacion: true,
    }
  }
  const valorBaja = limpio(input.eeBaja)
  if (input.motivoConcurso) {
    return {
      tipo: 'baja',
      etiqueta: 'Documento de origen (Baja)',
      valor: valorBaja,
      fuente: valorBaja ? 'eeBaja' : 'sin_dato',
      esCreacion: false,
    }
  }
  // Sin motivo tipificado (concursos importados/legacy): hoy solo existe eeBaja.
  return {
    tipo: valorBaja ? 'baja' : 'otro',
    etiqueta: valorBaja ? 'Documento de origen (Baja)' : 'Documento de origen',
    valor: valorBaja,
    fuente: valorBaja ? 'eeBaja' : 'sin_dato',
    esCreacion: false,
  }
}

// ── Etapa de un concurso (la usan el stepper y el filtro "Etapa") ──
// Mapeo etapa (2..5) → sub_estados que la componen. Única fuente de verdad del
// mapeo etapa↔sub_estado: la usan tanto etapaActual() (stepper visual) como el
// filtro "Etapa" (que manda `etapa` al back). La etapa 1 NO se enumera: es el
// complemento (vacante, no iniciado, a-caratulado y cualquier sub_estado no
// listado o null). Si se agrega un sub_estado nuevo, va acá y filtro+stepper
// quedan sincronizados. El servidor de dim_* usa esta misma función.
// `q-desierto` no se lista: al declararse desierto el concurso vuelve a la etapa 1.
// El back todavía lo agrupa en la 5 (lo cambia Jorge junto con el wizard sobre dim_*).
const SUB_ESTADOS_POR_ETAPA: Record<2 | 3 | 4 | 5, string[]> = {
  2: ['a-autzn', 'b-sorteo jur', 'c-dispo de llamado'],
  3: ['c2-inscripcion ex', 'd-examen publicado', 'e-orden de merito'],
  4: ['f-ifacs', 'g-insal'],
  5: [
    'h-tad',
    'i-carga docu',
    'j-apto med',
    'k-ite',
    'l-pycto de reso',
    'm-reso a la firma',
    'n-designado',
    'o-alta sial',
  ],
}

// Mapea el subEstado (con su prefijo de letra) al número de etapa 1..5.
export function etapaActual(subEstado: string | null): number {
  // El sub_estado llega de la BD en minúscula; se normaliza el lado del dato
  // (defensivo ante datos legacy) y se compara contra literales en minúscula.
  const s = (subEstado ?? '').toLowerCase()
  for (const etapa of [2, 3, 4, 5] as const) {
    if (SUB_ESTADOS_POR_ETAPA[etapa].includes(s)) return etapa
  }
  return 1 // vacante, no iniciado, a-caratulado y cualquier otro/null
}

// ── Paso del stepper (1..5) para la bandeja de Gestión de Concursos (dim_*) ──────────────────────────
// Se define por el sub-estado que trae el Excel del Actualizador. CPH usa las letras a…q (tabla de arriba);
// CEETPS usa el sub-estado numerado de la hoja ("2 - autorizado", "6 - tad"…) y, si algún concurso se
// calculó desde el wizard, las letras propias de CEETPS. Los pasos de CEETPS siguen a sus equivalentes CPH:
// dispo de llamado = 2, IFACS/INSAL = 4, TAD y designación = 5. El Excel de CEETPS no tiene un sub-estado
// que corresponda al paso 3 (inscripción / examen / orden de mérito).
const PASO_CEETPS_NUMERADO: Record<number, number> = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 5, 7: 5, 8: 5 }
const PASO_CEETPS_LETRA: Record<string, number> = {
  'a-caratulado': 1, 'vacante': 1, 'no iniciado': 1,
  'a-autzn': 2, 'b-dispo llamado': 2,
  'b2-inscripcion ex': 3, 'c-examen publicado': 3, 'd-orden de merito': 3,
  'e-ifacs': 4, 'f-insal': 4,
  'g-expediente desig': 5, 'h-dispo designacion': 5, 'i-designado': 5, 'j-alta sial': 5,
  'k-desierto': 1,
}
export interface PasoConcurso {
  /** Paso 1..5 conocido, o null si la base no alcanza para saberlo. */
  paso: number | null
  /** Cuando `paso` es null: el concurso ya pasó la etapa 1, o sea que está en el paso 2 o más. */
  minimo?: number
}
interface EntradaPaso {
  tipo?: string | null
  subEstado: string | null
  /** dim_concurso.etapa: la que fija el Actualizador (1 o 2; CEETPS puede traer 3..5). */
  etapa?: number | null
}
/**
 * Paso del stepper de un concurso dim_*.
 * - Sub-estado reconocido: el paso sale del mapeo. 'q-desierto' vuelve al paso 1 (regla de la etapa 1 del Actualizador).
 * - 'p-suspendido' (y sub-estado vacío o no reconocido): el sub-estado no dice en qué paso estaba. El Excel lo dice en
 *   ETAPA TABLERO, pero la base solo guarda dim_concurso.etapa (1 o 2): con etapa 1 el paso es 1; con etapa 2 se sabe
 *   que pasó el paso 1 pero no cuál es el real (queda sin resaltar hasta guardar ETAPA TABLERO completa).
 */
export function pasoConcurso({ tipo, subEstado, etapa }: EntradaPaso): PasoConcurso {
  const s = (subEstado ?? '').trim().toLowerCase()
  if (s === 'q-desierto') return { paso: 1 }
  if (tipo === 'ceetps') {
    const n = /^(\d+)\s*-/.exec(s)
    if (n && PASO_CEETPS_NUMERADO[Number(n[1])] !== undefined) return { paso: PASO_CEETPS_NUMERADO[Number(n[1])]! }
    const letra = PASO_CEETPS_LETRA[s]
    // 'a-caratulado' es el valor por defecto de casi todos los concursos CEETPS (también los de etapa 2 a 5): no dice
    // en qué paso están. Con etapa 2 o más manda la etapa real (la fija el wizard); con etapa 1 o sin etapa, paso 1.
    const esDefecto = s === 'a-caratulado' && etapa != null && etapa >= 2
    if (letra !== undefined && !esDefecto) return { paso: letra }
    if (esDefecto) return { paso: Math.min(etapa!, 5) }
  } else if (s) {
    const e = etapaActual(s)
    if (e > 1 || ['vacante', 'no iniciado', 'a-caratulado'].includes(s)) return { paso: e }
  }
  if (etapa != null) return etapa <= 1 ? { paso: 1 } : etapa >= 3 && tipo === 'ceetps' ? { paso: Math.min(etapa, 5) } : { paso: null, minimo: 2 }
  return s ? { paso: null } : { paso: 1 }
}
