// Situación de revista de una ocupación. El dato crudo del padrón puede venir
// con mayúsculas/tildes/espacios distintos ('Retencion de Cargo', 'Retención de
// cargo'); las queries SQL ya lo normalizan con lower(unaccent(trim(...))) y el
// código TS debe comparar con el mismo criterio.
export function normalizarSituacionRevista(valor: string | null | undefined): string {
  return (valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

export const esSituacionRetencion = (valor: string | null | undefined): boolean =>
  normalizarSituacionRevista(valor) === 'retencion de cargo'

export const esSituacionComision = (valor: string | null | undefined): boolean =>
  normalizarSituacionRevista(valor) === 'comision'
