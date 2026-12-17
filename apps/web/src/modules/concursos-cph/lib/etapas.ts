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
