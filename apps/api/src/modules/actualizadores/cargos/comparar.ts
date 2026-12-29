// Comparación PURA (sin base de datos) entre el Excel MSGC y el sistema. Solo lectura.
import { normClave } from '../../../dominio/actualizadores/normalizar.js'
import {
  acronimoDeCodigo, CATEGORIAS_CARGOS, ETIQUETAS_CATEGORIA, GRAVES,
  type ActividadSistema, type CategoriaCargos, type DatosSistema, type FilaExcelCargo, type FilaRetencion,
  type FilaSistemaCargo, type FilaTraza, type ItemReporte, type ResultadoComparacion, type ResumenLado,
} from './tipos.js'

/** Nomenclatura del Excel: "<código>-R" es nuestro "R-<código>" (reemplazo). */
export function normalizarCodigoExcel(codigo: string): string {
  const c = codigo.trim().toUpperCase()
  return /-R$/.test(c) ? `R-${c.replace(/-R$/, '')}` : c
}
/** El Excel trae los cargos AS de dirección con sigla "DGAH<sigla>": es el mismo efector (<sigla>). */
export function normalizarSiglaExcel(sigla: string | null): string | null {
  if (!sigla) return sigla
  const u = sigla.trim().toUpperCase()
  return /^DGAH./.test(u) ? u.slice(3) : u
}
/** Cargo de reemplazo de una retención: R-… (tipo R) o …-TTR (conducción). */
const esReemplazo = (c: FilaSistemaCargo): boolean =>
  c.tipoOrigen === 'R' || c.tipoOrigen === 'TTR' || /^(R|TTR)-/.test(c.codigo) || /-TTR$/.test(c.codigo)
/** Expediente reducido a año-número para cruzar (EX-2026-046624599- -GCABA-X -> 2026-46624599). */
function claveExpediente(v: string | null | undefined): string | null {
  const m = /(\d{4})-0*(\d{5,})/.exec((v ?? '').replace(/\s+/g, ''))
  return m ? `${m[1]}-${m[2]}` : null
}

/**
 * Mapeo Estado/Situación (una sola tabla para ajustar fácil). Estado se compara con dim_cargos.estado y
 * Situación con dim_cargos.sub_estado, por igualdad normalizada (sin acentos ni mayúsculas); sin conversión.
 * 'Vacante' como Estado solo existe en el Excel: se informa aparte y como dif_estado.
 */
export const MAPEO_ESTADO = {
  vigente: 'vigente',
  enValidacion: 'en validacion',
  noVigente: 'no vigente',
  estadoVacante: 'vacante',
  ocupado: 'ocupado',
  vacante: 'vacante',
} as const

const LIMITE_TEXTO = 200

interface Lado { estado: string | null; situacion: string | null }

const k = (v: unknown): string | null => normClave(v)

function resumenVacio(): ResumenLado {
  return {
    total: 0, vigentes: 0, enValidacion: 0, noVigente: 0, estadoVacante: 0, otroEstado: 0,
    ocupados: 0, vacantes: 0, sinSituacion: 0, vigentesOcupados: 0, vigentesVacantes: 0,
  }
}

function sumar(r: ResumenLado, l: Lado): void {
  const e = k(l.estado)
  const s = k(l.situacion)
  r.total++
  if (e === MAPEO_ESTADO.vigente) r.vigentes++
  else if (e === MAPEO_ESTADO.enValidacion) r.enValidacion++
  else if (e === MAPEO_ESTADO.noVigente) r.noVigente++
  else if (e === MAPEO_ESTADO.estadoVacante) r.estadoVacante++
  else r.otroEstado++
  if (s === MAPEO_ESTADO.ocupado) r.ocupados++
  else if (s === MAPEO_ESTADO.vacante) r.vacantes++
  else r.sinSituacion++
  if (e === MAPEO_ESTADO.vigente && s === MAPEO_ESTADO.ocupado) r.vigentesOcupados++
  if (e === MAPEO_ESTADO.vigente && s === MAPEO_ESTADO.vacante) r.vigentesVacantes++
}

const esVigenteOcupado = (l: Lado): boolean => k(l.estado) === MAPEO_ESTADO.vigente && k(l.situacion) === MAPEO_ESTADO.ocupado
const esNoVigenteOVacante = (l: Lado): boolean =>
  k(l.estado) === MAPEO_ESTADO.noVigente || k(l.estado) === MAPEO_ESTADO.estadoVacante || k(l.situacion) === MAPEO_ESTADO.vacante

function incrementar(m: Record<string, number>, clave: string | null | undefined): void {
  const c = clave ?? '(sin dato)'
  m[c] = (m[c] ?? 0) + 1
}

type Desglose = Record<string, { excel: ResumenLado; sistema: ResumenLado }>
function sumarDesglose(d: Desglose, clave: string | null, lado: 'excel' | 'sistema', l: Lado): void {
  const c = clave ?? '(sin dato)'
  const e = (d[c] ??= { excel: resumenVacio(), sistema: resumenVacio() })
  sumar(e[lado], l)
}

const recortar = (s: string): string => s.slice(0, LIMITE_TEXTO)

export function compararCargos(input: {
  excel: FilaExcelCargo[]
  retenciones: FilaRetencion[]
  traza?: FilaTraza[]
  sistema: DatosSistema
  avisos?: string[]
}): ResultadoComparacion {
  const { sistema } = input
  // Nomenclatura del Excel llevada a la del sistema (-R → R-, DGAH<sigla> → <sigla>).
  const excel = input.excel.map((f) => ({ ...f, codigo: normalizarCodigoExcel(f.codigo), sigla: normalizarSiglaExcel(f.sigla) }))
  const retenciones = input.retenciones.map((r) => ({ ...r, codigo: normalizarCodigoExcel(r.codigo), sigla: normalizarSiglaExcel(r.sigla) }))
  // Lo que no es diferencia de datos (solo de código): se cuenta aparte, no genera ítems.
  const ruido = { otroCodigoMismaNomenclatura: 0, ocupadoEnOtroCodigo: 0, reemplazosVacantes: 0, vacantesEnConcurso: 0 }
  const items: ItemReporte[] = []
  const agregar = (categoria: CategoriaCargos, clave: string, motivo: string, payload: Record<string, unknown>, fila?: number): void => {
    items.push({ categoria, clave: recortar(clave), motivo: recortar(motivo), filaOrigen: fila ?? null, payload })
  }

  // ── Índices ────────────────────────────────────────────────────────────────
  const excelPorCodigo = new Map<string, FilaExcelCargo>()
  const excelPorId = new Map<string, FilaExcelCargo[]>()
  for (const f of excel) {
    if (!excelPorCodigo.has(f.codigo)) excelPorCodigo.set(f.codigo, f)
    if (f.idSialRol) {
      const l = excelPorId.get(f.idSialRol)
      if (l) l.push(f)
      else excelPorId.set(f.idSialRol, [f])
    }
  }
  const sisPorCodigo = new Map<string, FilaSistemaCargo>()
  for (const c of sistema.cargos) sisPorCodigo.set(c.codigo, c)
  const actPorId = new Map<string, ActividadSistema>()
  for (const a of sistema.actividades) if (!actPorId.has(a.idSialRol)) actPorId.set(a.idSialRol, a)
  const ocupantePorCodigo = new Map<string, string>()
  for (const a of sistema.actividades) if (a.codigo && !ocupantePorCodigo.has(a.codigo)) ocupantePorCodigo.set(a.codigo, a.idSialRol)
  const retenidosSistema = new Set<string>()
  for (const c of sistema.cargos) if (c.cargoRetenidoCodigo) retenidosSistema.add(c.cargoRetenidoCodigo)
  const anterioresExcel = new Set<string>()
  for (const f of excel) if (f.codigoAnterior) anterioresExcel.add(f.codigoAnterior)

  const acrExcel = (f: FilaExcelCargo): string => f.acronimo ?? acronimoDeCodigo(f.codigo)
  const sisLado = (c: FilaSistemaCargo): Lado => ({ estado: c.estado, situacion: c.subEstado })
  const excLado = (f: FilaExcelCargo): Lado => ({ estado: f.estado, situacion: f.situacion })

  // ── Totales y desgloses ───────────────────────────────────────────────────
  const totExcel = resumenVacio()
  const totSistema = resumenVacio()
  const porSigla: Desglose = {}
  const porAcronimo: Desglose = {}
  const porCarrera: Desglose = {}
  const estadosExcel: Record<string, number> = {}
  const estadosSistema: Record<string, number> = {}
  const situacionesExcel: Record<string, number> = {}
  const situacionesSistema: Record<string, number> = {}
  const vacantesExcelPorBloque: Record<string, number> = {}
  let vacantesExcelSinConcurso = 0
  let excelSinId = 0
  for (const f of excel) {
    const l = excLado(f)
    sumar(totExcel, l)
    sumarDesglose(porSigla, f.sigla, 'excel', l)
    sumarDesglose(porAcronimo, acrExcel(f), 'excel', l)
    sumarDesglose(porCarrera, f.codigoRegistro, 'excel', l)
    incrementar(estadosExcel, f.estado)
    incrementar(situacionesExcel, f.situacion)
    if (!f.idSialRol) excelSinId++
    if (k(f.situacion) === MAPEO_ESTADO.vacante) {
      incrementar(vacantesExcelPorBloque, f.bloque)
      if (k(f.bloque) !== 'concurso') vacantesExcelSinConcurso++
    }
  }
  for (const c of sistema.cargos) {
    const l = sisLado(c)
    sumar(totSistema, l)
    sumarDesglose(porSigla, c.sigla, 'sistema', l)
    sumarDesglose(porAcronimo, acronimoDeCodigo(c.codigo), 'sistema', l)
    sumarDesglose(porCarrera, c.codigoRegistro, 'sistema', l)
    incrementar(estadosSistema, c.estado)
    incrementar(situacionesSistema, c.subEstado)
  }

  // ── Cobertura de personas (activo / retención de cargo / comisión) ───────
  const revistaExcel: Record<string, number> = {}
  const revistaSistema: Record<string, number> = {}
  const idsValidosExcel = new Set<string>()
  for (const [id, filas] of excelPorId) {
    const v = filas.find((f) => f.revista)
    if (v) { idsValidosExcel.add(id); incrementar(revistaExcel, v.revista) }
  }
  const idsValidosSistema = new Set<string>()
  for (const [id, a] of actPorId) {
    if (a.revista) { idsValidosSistema.add(id); incrementar(revistaSistema, a.revista) }
  }
  let personasEnAmbos = 0
  let personasSoloExcel = 0
  let personasSoloSistema = 0

  for (const id of idsValidosExcel) {
    if (actPorId.has(id)) { personasEnAmbos++; continue }
    personasSoloExcel++
    const f = excelPorId.get(id)!.find((x) => x.revista)!
    agregar('pers_solo_excel', id, `Figura en el Excel (${f.revista}) y no tiene actividad abierta en el sistema`, {
      sigla: f.sigla, acronimo: acrExcel(f), idSialRol: id, cuil: f.cuil, nombre: f.apellidoNombre,
      codigoExcel: f.codigo, revista: f.revista, puesto: f.literalPuesto,
    }, f.fila)
  }
  for (const id of idsValidosSistema) {
    if (excelPorId.has(id)) continue
    personasSoloSistema++
    const a = actPorId.get(id)!
    const c = a.codigo ? sisPorCodigo.get(a.codigo) : undefined
    const p = sistema.puestos.get(id)
    agregar('pers_solo_sistema', id, `Tiene actividad abierta (${a.revista}) en el sistema y no figura en el Excel`, {
      sigla: c?.sigla ?? p?.sigla ?? null, acronimo: a.codigo ? acronimoDeCodigo(a.codigo) : null, idSialRol: id,
      cuil: a.cuil, nombre: a.cuil ? sistema.nombres.get(a.cuil) ?? null : null,
      codigoSistema: a.codigo, revista: a.revista, puesto: p?.literalPuesto ?? null,
    })
  }

  // ── Comparación por ID SIAL Rol presente en ambos lados ──────────────────
  for (const [id, a] of actPorId) {
    const filas = excelPorId.get(id)
    if (!filas) continue
    const sisCargo = a.codigo ? sisPorCodigo.get(a.codigo) : undefined
    const coincidente = a.codigo ? filas.find((f) => f.codigo === a.codigo) : undefined
    const base = {
      idSialRol: id, cuil: a.cuil ?? filas[0]!.cuil, nombre: (a.cuil ? sistema.nombres.get(a.cuil) : null) ?? filas[0]!.apellidoNombre,
    }
    if (!coincidente) {
      const f0 = filas[0]!
      // Persona primero (Jorge, 11/12/2026): el código exacto no importa si la nomenclatura (acrónimo) coincide.
      if (a.codigo && filas.some((f) => acronimoDeCodigo(f.codigo) === acronimoDeCodigo(a.codigo!))) {
        ruido.otroCodigoMismaNomenclatura++
        continue
      }
      agregar('id_otro_cargo', id, `El Excel lo tiene en ${filas.map((f) => f.codigo).join(' / ')} y el sistema en ${a.codigo ?? '(sin código)'}`, {
        ...base, sigla: f0.sigla ?? sisCargo?.sigla ?? null, acronimo: acrExcel(f0),
        codigosExcel: filas.map((f) => f.codigo), codigoSistema: a.codigo,
      }, f0.fila)
      continue
    }
    const sigla = coincidente.sigla
    const acronimo = acrExcel(coincidente)
    if (a.revista !== coincidente.revista && (a.revista || coincidente.revista)) {
      agregar('dif_revista', id, `Revista: Excel ${coincidente.revista ?? '(otra)'} / sistema ${a.revista ?? a.situacionRevistaRaw ?? '(vacía)'}`, {
        ...base, sigla, acronimo, codigoExcel: coincidente.codigo, codigoSistema: a.codigo,
        excel: { revista: coincidente.revista }, sistema: { revista: a.revista, raw: a.situacionRevistaRaw },
      }, coincidente.fila)
    }
    const p = sistema.puestos.get(id)
    const pe = k(coincidente.literalPuesto)
    const ps = k(p?.literalPuesto)
    if (pe && ps && pe !== ps) {
      agregar('dif_puesto', id, `Puesto: Excel "${coincidente.literalPuesto}" / sistema "${p?.literalPuesto}"`, {
        ...base, sigla, acronimo, codigoExcel: coincidente.codigo, codigoSistema: a.codigo,
        excel: { puesto: coincidente.literalPuesto }, sistema: { puesto: p?.literalPuesto },
      }, coincidente.fila)
    }
  }

  // ── Comparación por código de cargo ──────────────────────────────────────
  for (const f of excel) {
    const c = sisPorCodigo.get(f.codigo)
    const excelInfo = { estado: f.estado, situacion: f.situacion, efector: f.sigla, codigoRegistro: f.codigoRegistro, idSialRol: f.idSialRol, bloque: f.bloque }
    if (!c) {
      const renombre = !!f.codigoAnterior && sisPorCodigo.has(f.codigoAnterior) && !excelPorCodigo.has(f.codigoAnterior)
      agregar('cargo_solo_excel', f.codigo,
        `Solo en el Excel (${f.estado ?? '-'} / ${f.situacion ?? '-'})${renombre ? `; posible renombre de ${f.codigoAnterior}` : ''}`,
        { sigla: f.sigla, acronimo: acrExcel(f), codigoExcel: f.codigo, idSialRol: f.idSialRol, nombre: f.apellidoNombre,
          excel: excelInfo, codigoAnterior: f.codigoAnterior, posibleRenombre: renombre }, f.fila)
      continue
    }
    const base = { sigla: f.sigla ?? c.sigla, acronimo: acrExcel(f), codigoExcel: f.codigo, codigoSistema: c.codigo, idSialRol: f.idSialRol }
    const sisInfo = { estado: c.estado, situacion: c.subEstado, efector: c.sigla, codigoRegistro: c.codigoRegistro }
    const le = excLado(f)
    let ls = sisLado(c)
    // Ocupado/Vacante por código: si la persona del Excel está activa en el sistema en otro código (o el ocupante
    // del sistema figura en el Excel en otro), es diferencia de código, no de situación: solo se compara el estado.
    const sitE = k(f.situacion)
    const sitS = k(c.subEstado)
    const ocupS = ocupantePorCodigo.get(c.codigo)
    if ((sitE === MAPEO_ESTADO.ocupado && sitS !== MAPEO_ESTADO.ocupado && !!f.idSialRol && actPorId.has(f.idSialRol))
      || (sitS === MAPEO_ESTADO.ocupado && sitE !== MAPEO_ESTADO.ocupado && !!ocupS && excelPorId.has(ocupS))) {
      ruido.ocupadoEnOtroCodigo++
      ls = { estado: c.estado, situacion: f.situacion }
    }
    if ((esVigenteOcupado(le) && esNoVigenteOVacante(ls)) || (esVigenteOcupado(ls) && esNoVigenteOVacante(le))) {
      agregar('estado_grave', f.codigo,
        `Excel ${f.estado ?? '-'}/${f.situacion ?? '-'} vs sistema ${c.estado ?? '-'}/${c.subEstado ?? '-'}`,
        { ...base, excel: excelInfo, sistema: sisInfo }, f.fila)
    } else if (k(f.estado) !== k(c.estado) || k(f.situacion) !== k(ls.situacion)) {
      agregar('dif_estado', f.codigo,
        `Excel ${f.estado ?? '-'}/${f.situacion ?? '-'} vs sistema ${c.estado ?? '-'}/${c.subEstado ?? '-'}`,
        { ...base, excel: excelInfo, sistema: sisInfo }, f.fila)
    }
    if (k(f.sigla) !== k(c.sigla) && (f.sigla || c.sigla)) {
      agregar('dif_efector', f.codigo, `Efector: Excel ${f.sigla ?? '-'} / sistema ${c.sigla ?? '-'}`,
        { ...base, excel: excelInfo, sistema: sisInfo }, f.fila)
    }
    if (k(f.codigoRegistro) !== k(c.codigoRegistro) && (f.codigoRegistro || c.codigoRegistro)) {
      agregar('dif_carrera', f.codigo, `Carrera: Excel ${f.codigoRegistro ?? '-'} / sistema ${c.codigoRegistro ?? '-'}`,
        { ...base, excel: excelInfo, sistema: sisInfo }, f.fila)
    }
  }
  for (const c of sistema.cargos) {
    if (excelPorCodigo.has(c.codigo)) continue
    const vacante = k(c.subEstado) !== MAPEO_ESTADO.ocupado
    // El Excel no lista los cargos de reemplazo vacantes ni las vacantes en concurso con nuestro código.
    if (vacante && esReemplazo(c)) { ruido.reemplazosVacantes++; continue }
    if (vacante && sistema.cargosConConcurso?.has(c.codigo)) { ruido.vacantesEnConcurso++; continue }
    const renombre = anterioresExcel.has(c.codigo)
    agregar('cargo_solo_sistema', c.codigo,
      `Solo en el sistema (${c.estado ?? '-'} / ${c.subEstado ?? '-'})${renombre ? '; es el Código anterior de un cargo del Excel' : ''}`,
      { sigla: c.sigla, acronimo: acronimoDeCodigo(c.codigo), codigoSistema: c.codigo,
        sistema: { estado: c.estado, situacion: c.subEstado, efector: c.sigla, codigoRegistro: c.codigoRegistro, tipoOrigen: c.tipoOrigen },
        posibleRenombre: renombre })
  }

  // ── Retenciones ──────────────────────────────────────────────────────────
  for (const r of retenciones) {
    const a = actPorId.get(r.idSialRol)
    if (a?.revista === 'retencion de cargo' || retenidosSistema.has(r.codigo)) continue
    const ex = excelPorCodigo.get(r.codigo)
    agregar('ret_sin_sistema', r.idSialRol,
      `${r.codigo} figura retenido en el Excel; el sistema ${a ? `tiene al ID en ${a.revista ?? a.situacionRevistaRaw ?? 'sin revista'}` : 'no tiene actividad abierta'} y ningún cargo lo retiene`,
      { sigla: r.sigla ?? ex?.sigla ?? null, acronimo: r.acronimo ?? acronimoDeCodigo(r.codigo), idSialRol: r.idSialRol,
        cuil: r.cuilTitular, nombre: ex?.apellidoNombre ?? null, codigoExcel: r.codigo, codigoSistema: a?.codigo ?? null, puesto: r.puesto })
  }

  // ── Concursos abiertos vs Traza (por expediente) ─────────────────────────
  const trazaPorEe = new Map<string, FilaTraza>()
  for (const t of input.traza ?? []) {
    const kk = claveExpediente(t.expediente)
    if (kk && !trazaPorEe.has(kk)) trazaPorEe.set(kk, { ...t, codigo: normalizarCodigoExcel(t.codigo) })
  }
  let concursosEnTraza = 0
  for (const cc of sistema.concursos ?? []) {
    const t = trazaPorEe.get(claveExpediente(cc.eeConcurso) ?? '') ?? trazaPorEe.get(claveExpediente(cc.eeBaja) ?? '')
    if (!t) continue
    concursosEnTraza++
    if (t.codigo === cc.codigo) continue
    agregar('concurso_dif_cargo', cc.codigo ?? cc.id,
      `El concurso (${cc.eeConcurso ?? cc.eeBaja}) está en ${cc.codigo ?? '(sin cargo)'} y la Traza lo pone en ${t.codigo} (${t.destino ?? '-'}, ${t.instancia ?? '-'})`,
      { sigla: cc.efector, concursoId: cc.id, codigoSistema: cc.codigo, codigoExcel: t.codigo, expediente: t.expediente,
        excel: { estado: `Traza: ${t.codigo}`, situacion: t.destino ?? undefined }, sistema: { estado: `Concurso: ${cc.codigo ?? '-'}` } }, t.fila)
  }

  // ── Informe ──────────────────────────────────────────────────────────────
  const categorias: Record<string, { cantidad: number; grave: boolean; etiqueta: string }> = {}
  for (const c of CATEGORIAS_CARGOS) categorias[c] = { cantidad: 0, grave: GRAVES.has(c), etiqueta: ETIQUETAS_CATEGORIA[c] }
  for (const it of items) categorias[it.categoria]!.cantidad++
  const graves = items.filter((i) => GRAVES.has(i.categoria)).length

  const informe: Record<string, unknown> = {
    excel: { filasCargos: excel.length, filasRetenciones: retenciones.length, filasSinIdSialRol: excelSinId },
    sistema: { cargos: sistema.cargos.length, actividadesAbiertas: sistema.actividades.length },
    totales: { excel: totExcel, sistema: totSistema },
    estados: { excel: estadosExcel, sistema: estadosSistema },
    situaciones: { excel: situacionesExcel, sistema: situacionesSistema },
    vacantes: {
      excel: totExcel.vacantes,
      excelPorBloque: vacantesExcelPorBloque,
      excelSinConcurso: vacantesExcelSinConcurso,
      sistema: totSistema.vacantes,
      sistemaSinConcurso: sistema.vacantesSinConcurso,
    },
    personas: {
      excel: idsValidosExcel.size, sistema: idsValidosSistema.size, enAmbos: personasEnAmbos,
      soloExcel: personasSoloExcel, soloSistema: personasSoloSistema,
      revistaExcel, revistaSistema,
    },
    desgloses: { sigla: porSigla, acronimo: porAcronimo, carrera: porCarrera },
    categorias,
    graves,
    totalDiferencias: items.length,
    avisos: input.avisos ?? [],
    // Diferencias solo de código (no se listan): misma persona con otro número del mismo acrónimo, ocupado/vacante
    // por estar la persona en otro código, reemplazos (R-/TTR) vacantes y vacantes en concurso que el Excel no lista.
    soloCodigo: ruido,
    concursos: { abiertos: sistema.concursos?.length ?? 0, enTraza: concursosEnTraza },
  }
  return { informe, items }
}
