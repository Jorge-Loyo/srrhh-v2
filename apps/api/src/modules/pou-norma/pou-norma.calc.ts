// Cálculos puros de la modificación de la norma POU (sin base de datos).
// cargos de una fila = dotación diaria × 7 + dotación semanal.

export const DIAS_SEMANA = 7

export const sinAcentos = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
export const normClave = (s: string | null | undefined) => sinAcentos(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
export const claveFila = (sigla: string, perfilPou: string, especialidadPou: string) =>
  `${sigla.toUpperCase()}|${normClave(perfilPou)}|${normClave(especialidadPou)}`

export const cargosDeDotacion = (diaria: number, semanal: number) => diaria * DIAS_SEMANA + semanal

export interface FilaNorma {
  sigla: string
  grupo: string
  nombreHospital: string
  ordenHospital: number
  perfil: string
  especialidad: string
  perfilPou: string
  especialidadPou: string
  dotacionDiaria: number
  dotacionSemanal: number
  orden: number
}

export interface FilaEditada {
  sigla: string
  perfilPou: string
  especialidadPou: string
  perfil: string
  especialidad: string
  dotacionDiaria: number
  dotacionSemanal: number
  /** Solo para un hospital que no está en la norma. */
  grupo?: string
  nombreHospital?: string
}

/**
 * Norma nueva = norma vigente con las filas editadas aplicadas. Las filas nuevas van al final de su
 * hospital; las que quedan en 0 diaria y 0 semanal salen de la norma.
 */
export function construirNormaNueva(vigente: FilaNorma[], editadas: FilaEditada[]): FilaNorma[] {
  const porClave = new Map(vigente.map((f) => [claveFila(f.sigla, f.perfilPou, f.especialidadPou), { ...f }]))
  const hospital = new Map<string, Pick<FilaNorma, 'grupo' | 'nombreHospital' | 'ordenHospital'>>()
  for (const f of vigente) if (!hospital.has(f.sigla)) hospital.set(f.sigla, f)
  let ordenHospitalNuevo = Math.max(0, ...vigente.map((f) => f.ordenHospital))
  const ordenMax = new Map<string, number>()
  for (const f of vigente) ordenMax.set(f.sigla, Math.max(ordenMax.get(f.sigla) ?? 0, f.orden))

  for (const e of editadas) {
    const k = claveFila(e.sigla, e.perfilPou, e.especialidadPou)
    const actual = porClave.get(k)
    if (actual) {
      actual.dotacionDiaria = e.dotacionDiaria
      actual.dotacionSemanal = e.dotacionSemanal
      continue
    }
    let h = hospital.get(e.sigla.toUpperCase())
    if (!h) {
      if (!e.grupo || !e.nombreHospital) throw new Error(`El hospital ${e.sigla} no está en la norma: falta grupo y nombre`)
      h = { grupo: e.grupo, nombreHospital: e.nombreHospital, ordenHospital: ++ordenHospitalNuevo }
      hospital.set(e.sigla.toUpperCase(), h)
    }
    const orden = (ordenMax.get(e.sigla.toUpperCase()) ?? 0) + 1
    ordenMax.set(e.sigla.toUpperCase(), orden)
    porClave.set(k, {
      sigla: e.sigla.toUpperCase(), ...h, perfil: e.perfil, especialidad: e.especialidad,
      perfilPou: e.perfilPou, especialidadPou: e.especialidadPou,
      dotacionDiaria: e.dotacionDiaria, dotacionSemanal: e.dotacionSemanal, orden,
    })
  }
  return [...porClave.values()]
    .filter((f) => f.dotacionDiaria > 0 || f.dotacionSemanal > 0)
    .sort((a, b) => a.ordenHospital - b.ordenHospital || a.orden - b.orden)
}

export type TipoAccion = 'alta' | 'baja' | 'transferencia' | 'pasaje_pof'

export interface AccionResuelta {
  tipo: TipoAccion
  codigoCargo?: string
  /** Fila de la que sale el cargo (baja, transferencia, pasaje a POF). */
  origen?: { sigla: string; perfilPou: string; especialidadPou: string }
  /** Fila a la que entra (alta, transferencia). */
  destino?: { sigla: string; perfilPou: string; especialidadPou: string }
  cantidad: number
  /** El cargo cuenta en el total del sistema (los retenidos no cubren la guardia). */
  cuentaEnTotal: boolean
}

export interface FilaResumen {
  clave: string
  sigla: string
  perfilPou: string
  especialidadPou: string
  cargosNormaAntes: number
  cargosNormaDespues: number
  sistemaAntes: number
  sistemaDespues: number
  /** Norma nueva − sistema después de las acciones: > 0 faltan cargos, < 0 sobran. */
  diferencia: number
}

export interface ResumenModificacion {
  cargosCreados: number
  cargosNoVigentes: number
  transferencias: number
  pasajesPof: number
  filasModificadas: number
  filasNuevas: number
  filasEliminadas: number
  filas: FilaResumen[]
}

/** Resumen de lo que hace la modificación: cargos por acción y cómo queda cada fila tocada. */
export function resumirModificacion(
  vigente: FilaNorma[],
  nueva: FilaNorma[],
  acciones: AccionResuelta[],
  sistemaTotalPorClave: Map<string, number>,
): ResumenModificacion {
  const antes = new Map(vigente.map((f) => [claveFila(f.sigla, f.perfilPou, f.especialidadPou), f]))
  const despues = new Map(nueva.map((f) => [claveFila(f.sigla, f.perfilPou, f.especialidadPou), f]))
  const delta = new Map<string, number>()
  const sumar = (k: string, n: number) => delta.set(k, (delta.get(k) ?? 0) + n)
  for (const a of acciones) {
    if (a.origen && a.cuentaEnTotal) sumar(claveFila(a.origen.sigla, a.origen.perfilPou, a.origen.especialidadPou), -a.cantidad)
    if (a.destino) sumar(claveFila(a.destino.sigla, a.destino.perfilPou, a.destino.especialidadPou), a.cantidad)
  }
  const tocadas = new Set<string>(delta.keys())
  for (const [k, f] of despues) {
    const a = antes.get(k)
    if (!a || a.dotacionDiaria !== f.dotacionDiaria || a.dotacionSemanal !== f.dotacionSemanal) tocadas.add(k)
  }
  for (const k of antes.keys()) if (!despues.has(k)) tocadas.add(k)

  const filas: FilaResumen[] = [...tocadas].map((k) => {
    const a = antes.get(k), d = despues.get(k)
    const ref = d ?? a
    const [sigla] = k.split('|')
    const cargosNormaAntes = a ? cargosDeDotacion(a.dotacionDiaria, a.dotacionSemanal) : 0
    const cargosNormaDespues = d ? cargosDeDotacion(d.dotacionDiaria, d.dotacionSemanal) : 0
    const sistemaAntes = sistemaTotalPorClave.get(k) ?? 0
    const sistemaDespues = sistemaAntes + (delta.get(k) ?? 0)
    return {
      clave: k, sigla: sigla!, perfilPou: ref?.perfilPou ?? k.split('|')[1]!, especialidadPou: ref?.especialidadPou ?? k.split('|')[2]!,
      cargosNormaAntes, cargosNormaDespues, sistemaAntes, sistemaDespues, diferencia: cargosNormaDespues - sistemaDespues,
    }
  }).sort((x, y) => x.clave.localeCompare(y.clave))

  return {
    cargosCreados: acciones.filter((a) => a.tipo === 'alta').reduce((s, a) => s + a.cantidad, 0),
    cargosNoVigentes: acciones.filter((a) => a.tipo === 'baja').length,
    transferencias: acciones.filter((a) => a.tipo === 'transferencia').length,
    pasajesPof: acciones.filter((a) => a.tipo === 'pasaje_pof').length,
    filasModificadas: [...despues.keys()].filter((k) => {
      const a = antes.get(k), d = despues.get(k)!
      return a && (a.dotacionDiaria !== d.dotacionDiaria || a.dotacionSemanal !== d.dotacionSemanal)
    }).length,
    filasNuevas: [...despues.keys()].filter((k) => !antes.has(k)).length,
    filasEliminadas: [...antes.keys()].filter((k) => !despues.has(k)).length,
    filas,
  }
}
