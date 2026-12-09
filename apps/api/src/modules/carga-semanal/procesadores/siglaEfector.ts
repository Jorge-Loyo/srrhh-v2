// Normaliza la SIGLA del Excel a la de dim_efectores. Algunas reparticiones aparecen escritas de
// más de una forma; se unifican para no partir un mismo efector en dos.
//   SSAME → SSSAME: Subsecretaría del SAME, a veces escrita con dos S (es el mismo efector).
const ALIAS_SIGLA: Record<string, string> = {
  SSAME: 'SSSAME',
}

export function normalizarSigla(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim().toUpperCase()
  if (s === '') return null
  return ALIAS_SIGLA[s] ?? s
}
