// Rutas del wizard de concursos dim. Cada rol entra por su lado y el flujo queda separado:
// - Gestión de Cargos (/cargos/concurso/:tipo/:id): Supervisión de Concursos caratula (etapa 1).
// - Concursos CPH / CEETPS (/concursos/:tipo/:id/wizard): los concursales llevan las etapas 2 a 5.
export type ContextoWizard = 'gestion' | 'concursos'
type Tipo = 'cph' | 'ceetps' | string

export const rutaWizardGestion = (tipo: Tipo, id: string) => `/cargos/concurso/${tipo}/${id}`
export const rutaWizardConcursos = (tipo: Tipo, id: string) => `/concursos/${tipo}/${id}/wizard`

/** Desde pantallas neutras (Cargos, Personas, KPIs): según en qué etapa está el concurso. */
export function rutaWizard(tipo: Tipo, id: string, etapa?: number | null): string {
  return etapa != null && etapa >= 2 ? rutaWizardConcursos(tipo, id) : rutaWizardGestion(tipo, id)
}
