// Código del cargo de reemplazo de una retención (decisión de Jorge, 12/2026; nomenclatura MSGC):
// - cargo de conducción → TTR (Titular Transitorio por Reemplazo): el código retenido con -TTR al final
//   (CPH-J-POF-00039 -> CPH-J-POF-00039-TTR), tipo_origen 'TTR'.
// - resto → R- adelante (CPH-P-04500 -> R-CPH-P-04500), tipo_origen 'R'.
import { esConduccionPorPrefijo } from './codigoCargo.js'

export function codigoReemplazo(codigoRetenido: string, conduccion = esConduccionPorPrefijo(codigoRetenido)): string {
  return conduccion ? `${codigoRetenido}-TTR` : `R-${codigoRetenido}`
}

export function tipoOrigenReemplazo(codigoRetenido: string, conduccion = esConduccionPorPrefijo(codigoRetenido)): 'R' | 'TTR' {
  return conduccion ? 'TTR' : 'R'
}

/** true si el código es de un cargo de reemplazo (R-…, …-TTR o el histórico TTR-…). */
export function esCodigoReemplazo(codigo: string | null | undefined): boolean {
  return !!codigo && (/^(R|TTR)-/.test(codigo) || /-TTR$/.test(codigo))
}
