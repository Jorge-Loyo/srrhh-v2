// Tipos compartidos del actualizador de concursos (lógica pura).

export type OrigenArchivo = 'cph' | 'ceetps'
export type MotivoOrigen = 'baja' | 'ampliacion' | 'retencion'
export type EstadoConcursoArchivo = 'no_iniciado' | 'autorizado' | 'activo' | 'finalizado' | 'suspendido'

/** Fila de un Excel ya normalizada (solo campos de etapa 1). */
export interface FilaConcursoNormalizada {
  origen: OrigenArchivo
  /** Hoja de origen (CPH: 'Base de Concursos'; CEETPS: la hoja '... 2.0'). */
  hoja: string
  /** Número de fila en el Excel (1 = primera fila de la hoja). */
  filaOrigen: number
  sigla: string | null
  motivoOrigen: MotivoOrigen | null
  origenCrudo: string | null
  origenDesconocido: boolean
  /** El motivo se dedujo (el TIPIFICADOR 1 era solo una etiqueta): no cambia el motivo de un concurso existente. */
  motivoInferido?: boolean
  eeBaja: string | null
  idSialRolBaja: string | null
  eeConcurso: string | null
  /** Expedientes tal como vienen en el Excel (formato completo, p. ej. EX-2026-27159655- -GCABA-HGAP). Se guardan así;
   *  la comparación usa eeBaja / eeConcurso (forma corta AAAA-número). */
  eeBajaCompleto: string | null
  eeConcursoCompleto: string | null
  estado: EstadoConcursoArchivo | null
  /** Estado vacío o no reconocido. */
  sinEstado: boolean
  /** CEETPS 'No Prospera'. */
  noProspera: boolean
  subEstado: string | null
  fechaBaja: Date | null
  escalafon: string | null
  puestoSolicitado: string | null
  puestoBaja: string | null
  especialidadSolicitada: string | null
  especialidadBaja: string | null
  cambioEspecialidad: boolean | null
  /** Código de seguimiento CPH-G-nnn / CPH-P-nnn (solo CPH). */
  codigoSeguimiento: string | null
  /** Etapa 1 a 5 según el sub-estado (el Actualizador nunca la baja: ver diff.ts). */
  etapa: 1 | 2 | 3 | 4 | 5 | null
  /** CEETPS: 'TIPIFICADOR / OBRA / SERVICIO' (informativo). */
  tipificadorObraServicio: string | null
  /** Todos los tipificadores formales de la fila: se cargan como etiquetas del concurso. */
  tipificadores: string[]
  // Los completa el service (FEAT-002) con consultas a la BD; el parseo no los conoce.
  tipoCargoId?: number | null
  especialidadId?: number | null
  codigoCargoMapeo?: string | null
  /** Cargo al que irá el concurso nuevo (cargo de la baja o su R-); lo fija el service con resolverCargoBaja. */
  cargoDestino?: string | null
  resolucionCargo?: ResolucionCargo
}

/** Concurso de la BD (dim_concurso + hijo cph/ceetps) ya cargado en memoria. */
export interface ConcursoExistente {
  id: string
  tipo: OrigenArchivo
  efector: string
  motivoOrigen: string | null
  eeBaja: string | null
  idSialRolBaja: string | null
  eeConcurso: string | null
  codigoCargo: string | null
  codigoCargoMapeo: string | null
  estado: string | null
  etapa: number | null
  tipoCargoId: number | null
  especialidadId: number | null
  // Campos del hijo
  fechaBaja: Date | null
  subEstado: string | null
  cambioEspecialidad: boolean | null
  puestoSolicitado: string | null
  especialidadSolicitada: string | null
}

export interface ResultadoMatch {
  estado: 'existente' | 'nuevo' | 'ambiguo'
  concursoId: string | null
  /** Clave con la que se resolvió (o se detectó la duplicación). */
  clave: string | null
  motivo?: string
}

export type CategoriaItem = 'nuevo' | 'modificado' | 'sin_cambios' | 'ambiguo' | 'no_actualizado' | 'solo_sistema'

export interface CambioCampo {
  campo: string
  anterior: unknown
  nuevo: unknown
}

// ─── Cargo de la baja (concursos que nacen de una baja) ────────────────────────
export type MotivoPropuestaCargo = 'sin_cargo' | 'sin_baja' | 'cargo_ocupado' | 'sin_regla'
/** Datos con los que se crearía el cargo propuesto. */
export interface DatosPropuestaCargo {
  efector: string | null
  codigoRegistro: string
  tipoCargoId: number | null
  especialidadId: number | null
  literalPuesto: string | null
  especialidad: string | null
  /** Cargo de la baja cuando se resolvió pero está ocupado por otra persona. */
  codigoCargoBaja: string | null
  ocupante: string | null
}
/**
 * Cómo se resolvió el cargo del concurso que nace de una baja:
 * - vinculado: el cargo de la persona de la baja (libre u ocupado solo por ella).
 * - retencion: la persona retiene ese cargo; el concurso es del cargo de reemplazo R-<cargo>.
 * - propuesta: no hay cargo que vincular; se propone crear uno (lo acepta o rechaza el usuario).
 */
export type ResolucionCargo =
  | {
    tipo: 'vinculado'; codigoCargo: string; fuente: 'actividad' | 'mapeo' | 'vacante'
    /** Vacante tomada para la baja de una persona que no tenía cargo: al cargar el concurso se mapea ese rol al cargo. */
    mapearRol?: string
  }
  | { tipo: 'retencion'; codigoCargo: string; cargoRetenido: string; fuente: 'actividad' | 'mapeo' }
  | {
    tipo: 'propuesta'; motivo: MotivoPropuestaCargo; detalle: string; prefijo: string | null; datos: DatosPropuestaCargo
    /** La baja está confirmada (Bajas SIAL o bajas semanales) y la persona no tenía cargo: se crea sin pedir aceptación. */
    automatica?: boolean
    /** Se rechaza sola: no se crea el cargo ni se carga el concurso (concurso suspendido, o guardia sin vacante libre). */
    descartada?: boolean
  }
