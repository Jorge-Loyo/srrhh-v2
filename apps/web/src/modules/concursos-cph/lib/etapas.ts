// Mapeo etapa (2..5) → sub_estados que la componen. Única fuente de verdad del
// mapeo etapa↔sub_estado: la usan tanto etapaActual() (stepper visual) como el
// filtro "Etapa" (que manda `etapa` al back). La etapa 1 NO se enumera: es el
// complemento (vacante, no iniciado, a-caratulado y cualquier sub_estado no
// listado o null). Si se agrega un sub_estado nuevo, va acá y filtro+stepper
// quedan sincronizados. El back replica este mismo mapeo (ver etapasSubEstados
// en concursos-cph.service.ts).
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
