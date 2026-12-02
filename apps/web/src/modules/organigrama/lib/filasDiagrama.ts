/**
 * Coordenada Y de cada fila del diagrama, dadas las alturas de las filas que
 * tienen otra debajo. Con un alto fijo, un nodo alto casi tocaba a sus hijos y
 * la línea que los une se dibujaba en rulo.
 */
export function posicionesDeFilas(alturas: number[], separacion: number): number[] {
  return alturas.reduce((filas, alto) => [...filas, filas[filas.length - 1]! + alto + separacion], [0])
}
