export const TIPOS_CARGA = ['cargos_salud', 'bajas_salud', 'arbol', 'ocupacion_pou', 'pou_decreto'] as const

export type TipoCarga = (typeof TIPOS_CARGA)[number]

export const PATRONES_TIPO: Array<{ patron: RegExp; tipo: TipoCarga }> = [
  { patron: /cargos[_\s-]*salud/i,  tipo: 'cargos_salud' },
  { patron: /bajas[_\s-]*salud/i,   tipo: 'bajas_salud' },
  { patron: /arbol[_\s-]*salud/i,   tipo: 'arbol' },
  { patron: /ocupacion[_\s-]*pou/i, tipo: 'ocupacion_pou' },
  { patron: /pou[_\s-]*decreto/i,   tipo: 'pou_decreto' },
  { patron: /decreto[_\s-]*315/i,   tipo: 'pou_decreto' },
  { patron: /historico.*pou/i,       tipo: 'pou_decreto' },
]

export function detectarTipo(filename: string): TipoCarga | null {
  for (const { patron, tipo } of PATRONES_TIPO) {
    if (patron.test(filename)) return tipo
  }
  return null
}

