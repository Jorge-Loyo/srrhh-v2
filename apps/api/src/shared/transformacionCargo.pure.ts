import { prefijoCodigoMsgc } from './acronimoMsgc.js'

/** Prefijo de un código de cargo: `ENF-ATP-00012` -> `ENF-ATP`, `R-CPH-G-000123` -> `R-CPH-G`, `CPH-J-POF-00039-TTR` -> `CPH-J-POF`. */
export function prefijoDeCodigo(codigoCargo: string): string {
  return codigoCargo.trim().toUpperCase().replace(/-TTR$/, '').replace(/-\d+$/, '')
}

const esEnfermeria = (literalPuesto: string) => /enfermer/i.test(literalPuesto)

/**
 * Prefijos que admite una carrera/puesto, partiendo del prefijo del cargo de origen (se conservan
 * CPH-G / CPH-P y las jefaturas -J). ENF-ATP solo para la carrera 87 con puesto de enfermería.
 */
export function prefijosPermitidos(e: { cr: string; literalPuesto: string; prefijoOrigen?: string | null }): string[] {
  const origen = (e.prefijoOrigen ?? '').replace(/^R-/, '')
  const lista = new Set<string>()
  const variantes: Array<'Planta' | 'GUARDIA'> = e.cr === '37' || e.cr === '22' ? ['Planta', 'GUARDIA'] : ['Planta']
  for (const plantaGuardia of variantes) {
    const p = prefijoCodigoMsgc({ cr: e.cr, literalPuesto: e.literalPuesto, plantaGuardia, tieneLineaArbol: false })
    if (p) lista.add(p)
  }
  if (origen && /(^|-)J(-|$)/.test(origen)) {
    const conLinea = prefijoCodigoMsgc({ cr: e.cr, literalPuesto: e.literalPuesto, plantaGuardia: 'Planta', tieneLineaArbol: true })
    if (conLinea && origen.startsWith(conLinea.split('-')[0]!)) lista.add(origen)
  }
  if (e.cr === '87' && esEnfermeria(e.literalPuesto)) lista.add('ENF-ATP')
  return [...lista]
}

/** Prefijo por defecto del cargo nuevo: el de origen si sigue siendo válido, si no el primero permitido. */
export function prefijoDestino(e: {
  cr: string
  literalPuesto: string
  prefijoOrigen: string
  prefijoElegido?: string | null
}): string | null {
  const permitidos = prefijosPermitidos(e)
  if (e.prefijoElegido) return permitidos.includes(e.prefijoElegido) ? e.prefijoElegido : null
  const origenSinR = e.prefijoOrigen.replace(/^R-/, '')
  if (permitidos.includes(origenSinR)) return e.prefijoOrigen
  return permitidos[0] ?? null
}

