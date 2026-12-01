const MS_DIA = 86_400_000

// Inicio (00:00 UTC) del día de `d`. Las fechas de vencimiento (periodoHasta) se
// guardan como DATE (medianoche UTC), así que se comparan por día calendario.
const inicioDiaUtc = (d: Date): number => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())

/**
 * Días calendario (UTC) entre `ahora` y la fecha de vencimiento: 0 el mismo día
 * del vencimiento, negativo si ya venció. Restar timestamps con Math.floor daba
 * -1 el día del vencimiento (la medianoche ya pasó) y "vencido" un día antes.
 */
export function diasRestantesHasta(vencimiento: Date, ahora: Date = new Date()): number {
  return Math.round((inicioDiaUtc(vencimiento) - inicioDiaUtc(ahora)) / MS_DIA)
}
