// Etapa en la que abre el wizard CEETPS (CEETPS_MODULO_SOBRE_DIM.md, "etapa en la que abre").
//
// Un concurso que llega desde Gestión de Cargos no tiene datos de las etapas 2 a 5: abre en la
// etapa 2. Los que vinieron de la carga inicial ya traen datos de etapas más avanzadas (IFACS,
// expediente de designación, apto médico…) pero no el tipo de gestión ni el jurado, que la carga
// nunca trajo, y la regla del Sprint 27 deja la etapa 2 "en curso" hasta tenerlos. Para que esos
// concursos no abran en la etapa 2 se elige la etapa MÁS AVANZADA que ya tiene datos cargados.
// No cambia qué etapa se considera completa: solo dónde se abre.

export type EtapaInicialId = 'inscripcion' | 'ifacs_insal' | 'designacion'

type Valor = unknown
export interface DatosParaEtapaInicial {
  cronograma?: Record<string, Valor> | null
  fechaIfacs?: Valor
  fechaInsal?: Valor
  inscriptoReservadoId?: Valor
  expedienteDesignacion?: Valor
  dispoDesignacion?: Valor
  fechaDispoDesignacion?: Valor
  fechaAptoMedico?: Valor
  numeroAptoMedico?: Valor
  estadoApto?: Valor
  tramiteDesignacion?: Valor
  cargaDocumentacion?: Valor
  proyectoResolucion?: Valor
  resoALaFirma?: Valor
  resolucionConvalidacion?: Valor
  resolucionDesignacion?: Valor
  fechaResolucion?: Valor
  designadoRefCuil?: Valor
  codigoSial?: Valor
}

const hay = (v: Valor) => v !== null && v !== undefined && v !== '' && v !== false

const CAMPOS_ETAPA_5: (keyof DatosParaEtapaInicial)[] = [
  'expedienteDesignacion',
  'dispoDesignacion',
  'fechaDispoDesignacion',
  'fechaAptoMedico',
  'numeroAptoMedico',
  'estadoApto',
  'tramiteDesignacion',
  'cargaDocumentacion',
  'proyectoResolucion',
  'resoALaFirma',
  'resolucionConvalidacion',
  'resolucionDesignacion',
  'fechaResolucion',
  'designadoRefCuil',
  'codigoSial',
]

/** Etapa más avanzada con datos cargados, o null si no hay datos más allá de la etapa 2 (se abre en la primera visible). */
export function etapaInicialPorDatos(c: DatosParaEtapaInicial | null | undefined): EtapaInicialId | null {
  if (!c) return null
  if (CAMPOS_ETAPA_5.some((k) => hay(c[k]))) return 'designacion'
  if (hay(c.fechaIfacs) || hay(c.fechaInsal) || hay(c.inscriptoReservadoId)) return 'ifacs_insal'
  if (Object.values(c.cronograma ?? {}).some(hay)) return 'inscripcion'
  return null
}
