// Etapa 1 del wizard CEETPS: se ve siempre, pero dentro del módulo Concursos CEETPS (desdeEtapa > 1) es solo lectura.
// La edita únicamente SGRASV / Supervisión de Concursos desde Gestión de Cargos (desdeEtapa = 1). Jorge, 17/12.

/** ¿La etapa se muestra pero no se edita desde este punto de entrada? */
export function etapa1SoloLectura(desdeEtapa: number, etapaId: string): boolean {
  return etapaId === 'baja' && desdeEtapa > 1
}

/** Etapa que se abre por defecto: la activa a partir de `desdeEtapa`, si no la primera a partir de ahí. */
export function etapaPorDefecto(
  etapas: { id: string; numero: number; estado: string }[],
  desdeEtapa: number,
): string {
  const desde = etapas.filter((e) => e.numero >= desdeEtapa)
  return (desde.find((e) => e.estado === 'activa') ?? desde[0])?.id ?? 'baja'
}
