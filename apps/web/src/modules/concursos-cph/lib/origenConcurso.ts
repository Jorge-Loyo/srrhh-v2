// Tipo de origen de un concurso a partir de dim_concurso.motivo_origen.
// Hay dos vocabularios: el del Actualizador de concursos (baja / ampliacion / retencion) y el de las
// gestiones del sistema (alta_por_baja / nuevo_cargo / retencion_de_cargo / cobertura_dotacion, más
// baja_gestionable / puesto_nuevo_gestionable cuando el concurso nace de una incidencia).

export type TipoOrigenConcurso = 'alta_por_baja' | 'ampliacion' | 'retencion' | 'cobertura'

const MOTIVOS: Record<TipoOrigenConcurso, readonly string[]> = {
  alta_por_baja: ['baja', 'alta_por_baja', 'baja_gestionable'],
  ampliacion:    ['ampliacion', 'nuevo_cargo', 'puesto_nuevo_gestionable'],
  retencion:     ['retencion', 'retencion_de_cargo'],
  cobertura:     ['cobertura_dotacion'],
}

export const ORIGEN_LABEL: Record<TipoOrigenConcurso, string> = {
  alta_por_baja: 'Alta por baja',
  ampliacion:    'Ampliación',
  retencion:     'Retención',
  cobertura:     'Cobertura',
}

export const ORIGEN_BADGE: Record<TipoOrigenConcurso, string> = {
  alta_por_baja: 'bg-orange-100 text-orange-800',
  ampliacion:    'bg-blue-100 text-blue-700',
  retencion:     'bg-yellow-100 text-yellow-800',
  cobertura:     'bg-purple-100 text-purple-800',
}

export function tipoOrigenConcurso(motivo: string | null | undefined): TipoOrigenConcurso | null {
  if (!motivo) return null
  const m = motivo.trim().toLowerCase()
  for (const tipo of Object.keys(MOTIVOS) as TipoOrigenConcurso[]) {
    if (MOTIVOS[tipo].includes(m)) return tipo
  }
  return null
}

/** Valores de motivo_origen que corresponden a un tipo (para filtrar en la API). */
export function motivosDeTipo(tipo: TipoOrigenConcurso): string[] {
  return [...MOTIVOS[tipo]]
}
