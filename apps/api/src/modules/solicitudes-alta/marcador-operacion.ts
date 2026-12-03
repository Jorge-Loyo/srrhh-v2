// Marcador de operación sobre un cargo existente. Lo arma AltaCargosPage en
// `observaciones` de la solicitud:
//   pou_a_pof:<ref> | pou_eliminar:<ref> | pou_modificar:<ref>
//   nodo:<sigla>|<codRep>|<path>|origen:<ref>   (Editar Estructura)
// `<ref>` es el código de cargo de dim_cargos (o un UUID legacy).
// `nodo:...` sin `origen:` es un alta nueva de Estructura: no es una operación (null).
import { parsearNodoEstructura } from '../autorizaciones/autorizaciones.service.js'

export type OperacionCargo = 'pou_a_pof' | 'pou_eliminar' | 'pou_modificar' | 'editar_estructura'

export interface MarcadorOperacion {
  operacion: OperacionCargo
  origenRef: string
  nodo?: { sigla: string; codigoReparticion: string }
}

const OPERACIONES_POU: Record<string, OperacionCargo> = {
  pou_a_pof: 'pou_a_pof',
  pou_eliminar: 'pou_eliminar',
  pou_modificar: 'pou_modificar',
}

export function parsearMarcadorOperacion(observaciones: string | null | undefined): MarcadorOperacion | null {
  const texto = observaciones?.trim()
  if (!texto) return null
  if (texto.startsWith('nodo:')) {
    const idx = texto.lastIndexOf('|origen:')
    if (idx < 0) return null
    const origenRef = texto.slice(idx + '|origen:'.length).trim()
    const nodo = parsearNodoEstructura(texto)
    if (!origenRef || !nodo) return null
    return { operacion: 'editar_estructura', origenRef, nodo }
  }
  const m = /^(pou_a_pof|pou_eliminar|pou_modificar):(\S+)$/.exec(texto)
  if (!m) return null
  return { operacion: OPERACIONES_POU[m[1]!]!, origenRef: m[2]! }
}
