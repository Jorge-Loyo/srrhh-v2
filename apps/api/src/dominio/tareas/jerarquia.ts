// ─── Jerarquía de roles: descendientes (función PURA, testeable sin BD) ──────
// BFS hacia abajo sobre las aristas (rolHijoSlug → rolPadreSlug) partiendo del
// rol raíz, devolviendo los slugs de todos los roles hijos/nietos/etc. El
// visited-set corta ciclos y diamantes (multi-padre/multi-hijo). NO incluye la
// raíz. Mismo patrón "función pura separada del acceso a datos" que
// elegirSlugResolutor en autorizaciones.service.ts.
export function descendientesDeJerarquia(
  filas: { rolHijoSlug: string; rolPadreSlug: string }[],
  rolSlugRaiz: string,
): string[] {
  // Índice padre → hijos para no recorrer todas las filas en cada paso.
  const hijosPorPadre = new Map<string, string[]>()
  for (const { rolHijoSlug, rolPadreSlug } of filas) {
    const lista = hijosPorPadre.get(rolPadreSlug)
    if (lista) lista.push(rolHijoSlug)
    else hijosPorPadre.set(rolPadreSlug, [rolHijoSlug])
  }

  const visitados = new Set<string>()
  const resultado: string[] = []
  const cola: string[] = [...(hijosPorPadre.get(rolSlugRaiz) ?? [])]

  while (cola.length > 0) {
    const actual = cola.shift()!
    if (visitados.has(actual) || actual === rolSlugRaiz) continue
    visitados.add(actual)
    resultado.push(actual)
    for (const hijo of hijosPorPadre.get(actual) ?? []) {
      if (!visitados.has(hijo)) cola.push(hijo)
    }
  }

  return resultado
}

