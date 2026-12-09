// Bajas Salud trae todo el historial de bajas (años). Solo las bajas de ESTA carga
// (puestos cuya actividad abierta se cerró ahora) cambian el estado del cargo o crean incidencias.

/** Filas del archivo de bajas cuya actividad se cerró en esta carga. */
export function filtrarBajasNuevas<T extends { idSialRol: string }>(filas: T[], cerradasEnEstaCarga: Set<string>): T[] {
  return filas.filter((f) => cerradasEnEstaCarga.has(f.idSialRol))
}

export interface EstadoCargoActual {
  codigoCargo: string
  estado: string | null
  subEstado: string | null
}

/**
 * Cargos que pasan a "En validación / Vacante": estaban ocupados, no están No vigente,
 * no tienen otro ocupante con actividad abierta y no son base de una jefatura ocupada.
 */
export function cargosQuePasanAVacante(
  cargos: EstadoCargoActual[],
  conOcupanteAbierto: Set<string>,
  basesProtegidas: Set<string>,
): string[] {
  return cargos
    .filter((c) => c.estado !== 'No vigente' && c.subEstado === 'Ocupado')
    .filter((c) => !conOcupanteAbierto.has(c.codigoCargo) && !basesProtegidas.has(c.codigoCargo))
    .map((c) => c.codigoCargo)
}
