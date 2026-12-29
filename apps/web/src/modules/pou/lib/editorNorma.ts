// Estado y cálculos del editor de la norma POU (sin React). Misma clave de fila que la API
// (apps/api/src/modules/pou-norma/pou-norma.calc.ts). cargos de una fila = diaria × 7 + semanal.

export const DIAS_SEMANA = 7

export const normClave = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
export const claveFila = (sigla: string, perfilPou: string, especialidadPou: string) =>
  `${sigla.toUpperCase()}|${normClave(perfilPou)}|${normClave(especialidadPou)}`
export const cargosDeDotacion = (diaria: number, semanal: number) => diaria * DIAS_SEMANA + semanal

export interface SistemaFila {
  total: number
  ocupado: number
  retenido: number
  vacante: number
  concurso: number
  validacion: number
  ocupadosPorDia: number[]
  ocupadosSinDia: number
}

export const SISTEMA_VACIO: SistemaFila = {
  total: 0, ocupado: 0, retenido: 0, vacante: 0, concurso: 0, validacion: 0, ocupadosPorDia: [0, 0, 0, 0, 0, 0, 0], ocupadosSinDia: 0,
}

export interface FilaNormaVigente {
  clave: string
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
  sistema: SistemaFila
  semanal: { diaria: number; semanal: number } | null
}

/** Categoría del cargo en su fila: activo (ocupado que cubre la guardia), vacante (incluye concurso y validación) o retenido. */
export type CategoriaCargo = 'activo' | 'vacante' | 'retenido'

export type AccionEditor =
  | { id: string; tipo: 'alta'; destino: string; cantidad: number }
  | { id: string; tipo: 'baja' | 'pasaje_pof'; codigoCargo: string; origen: string; categoria: CategoriaCargo }
  | { id: string; tipo: 'transferencia'; codigoCargo: string; origen: string; destino: string; categoria: CategoriaCargo }

export interface Edicion {
  /** Dotación nueva por clave de fila (solo las tocadas). */
  dotacion: Record<string, { diaria: number; semanal: number }>
  /** Filas que el hospital no tenía en la norma. */
  filasNuevas: FilaNormaVigente[]
  acciones: AccionEditor[]
}

export const EDICION_VACIA: Edicion = { dotacion: {}, filasNuevas: [], acciones: [] }

export function categoriaDeCargo(c: { subEstado: string | null }): CategoriaCargo {
  if (c.subEstado === 'retenido') return 'retenido'
  if (c.subEstado === 'ocupado') return 'activo'
  return 'vacante'
}

export interface CalculoFila {
  diaria: number
  semanal: number
  editada: boolean
  cargosNormaAntes: number
  cargosNormaDespues: number
  activosAntes: number
  vacantesAntes: number
  retenidosAntes: number
  activos: number
  vacantes: number
  retenidos: number
  altas: number
  /** Cargos con acción que salen de la fila. */
  salen: number
  /** Cargos que entran por transferencia. */
  entran: number
  /** Norma nueva − (activos + vacantes después): > 0 faltan cargos, < 0 sobran. */
  diferencia: number
  diferenciaAntes: number
}

export function calcularFila(f: FilaNormaVigente, e: Edicion): CalculoFila {
  const d = e.dotacion[f.clave]
  const diaria = d?.diaria ?? f.dotacionDiaria
  const semanal = d?.semanal ?? f.dotacionSemanal
  const activosAntes = f.sistema.ocupado
  const retenidosAntes = f.sistema.retenido
  const vacantesAntes = Math.max(0, f.sistema.total - f.sistema.ocupado)
  const mov = { activo: 0, vacante: 0, retenido: 0 }
  let altas = 0, salen = 0, entran = 0
  for (const a of e.acciones) {
    if (a.tipo === 'alta') { if (a.destino === f.clave) { altas += a.cantidad; mov.vacante += a.cantidad } continue }
    if (a.origen === f.clave) { salen++; mov[a.categoria]-- }
    if (a.tipo === 'transferencia' && a.destino === f.clave) { entran++; mov[a.categoria]++ }
  }
  const activos = activosAntes + mov.activo
  const vacantes = vacantesAntes + mov.vacante
  const retenidos = retenidosAntes + mov.retenido
  const cargosNormaAntes = f.dotacionDiaria * DIAS_SEMANA + f.dotacionSemanal
  const cargosNormaDespues = cargosDeDotacion(diaria, semanal)
  return {
    diaria, semanal, editada: diaria !== f.dotacionDiaria || semanal !== f.dotacionSemanal,
    cargosNormaAntes, cargosNormaDespues, activosAntes, vacantesAntes, retenidosAntes,
    activos, vacantes, retenidos, altas, salen, entran,
    diferencia: cargosNormaDespues - (activos + vacantes),
    diferenciaAntes: cargosNormaAntes - (activosAntes + vacantesAntes),
  }
}

export function hayCambios(e: Edicion, filas: FilaNormaVigente[]): boolean {
  if (e.acciones.length > 0 || e.filasNuevas.length > 0) return true
  return filas.some((f) => calcularFila(f, e).editada)
}

interface FilaRefBody { sigla: string; perfilPou: string; especialidadPou: string }

export interface CuerpoModificacion {
  expediente: string
  observaciones?: string
  filas: (FilaRefBody & { perfil: string; especialidad: string; dotacionDiaria: number; dotacionSemanal: number; grupo?: string; nombreHospital?: string })[]
  acciones: (
    | { tipo: 'alta'; destino: FilaRefBody; cantidad: number }
    | { tipo: 'baja' | 'pasaje_pof'; codigoCargo: string }
    | { tipo: 'transferencia'; codigoCargo: string; destino: FilaRefBody }
  )[]
}

/** Cuerpo de POST /api/v1/pou-norma/modificaciones a partir de la edición. */
export function cuerpoModificacion(filas: FilaNormaVigente[], e: Edicion, expediente: string, observaciones?: string): CuerpoModificacion {
  const todas = [...filas, ...e.filasNuevas]
  const porClave = new Map(todas.map((f) => [f.clave, f]))
  const ref = (clave: string): FilaRefBody => {
    const f = porClave.get(clave)
    if (!f) throw new Error(`Fila desconocida: ${clave}`)
    return { sigla: f.sigla, perfilPou: f.perfilPou, especialidadPou: f.especialidadPou }
  }
  const filasBody = todas
    .map((f) => ({ f, c: calcularFila(f, e) }))
    .filter(({ f, c }) => c.editada || e.filasNuevas.includes(f))
    .map(({ f, c }) => ({
      sigla: f.sigla, perfilPou: f.perfilPou, especialidadPou: f.especialidadPou, perfil: f.perfil, especialidad: f.especialidad,
      dotacionDiaria: c.diaria, dotacionSemanal: c.semanal,
      ...(e.filasNuevas.includes(f) ? { grupo: f.grupo, nombreHospital: f.nombreHospital } : {}),
    }))
  const acciones = e.acciones.map((a) => {
    if (a.tipo === 'alta') return { tipo: 'alta' as const, destino: ref(a.destino), cantidad: a.cantidad }
    if (a.tipo === 'transferencia') return { tipo: 'transferencia' as const, codigoCargo: a.codigoCargo, destino: ref(a.destino) }
    return { tipo: a.tipo, codigoCargo: a.codigoCargo }
  })
  return { expediente: expediente.trim(), ...(observaciones?.trim() ? { observaciones: observaciones.trim() } : {}), filas: filasBody, acciones }
}

// Perfiles del Anexo I y su clave en la norma semanal / cargos POU.
export const PERFILES_ANEXO = [
  'Jefe de UNIDAD', 'Jefe de SECCIÓN', 'Médico/a', 'Médico/a con Especialidad en', 'Profesional', 'Técnico/a en',
] as const

export function clavePouDePerfil(perfil: string, especialidad: string): { perfilPou: string; especialidadPou: string } {
  if (/^jefe de unidad/i.test(perfil)) return { perfilPou: 'jefe de unidad', especialidadPou: 'jefe de unidad' }
  if (/^jefe de secci/i.test(perfil)) return { perfilPou: 'jefe de seccion', especialidadPou: 'jefe de seccion' }
  if (perfil === 'Médico/a') return { perfilPou: 'profesional de la guardia medico', especialidadPou: 'sin especialidad' }
  if (perfil === 'Médico/a con Especialidad en') return { perfilPou: 'especialista en la guardia medico', especialidadPou: normClave(especialidad) }
  if (perfil === 'Técnico/a en') return { perfilPou: 'tecnico/a de la salud', especialidadPou: normClave(especialidad) }
  return { perfilPou: 'profesional de la salud', especialidadPou: normClave(especialidad) }
}

export const perfilLleva = (perfil: string) => !/^jefe/i.test(perfil) && perfil !== 'Médico/a'
