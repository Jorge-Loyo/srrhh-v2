/**
 * Renumeración MSGC: cálculo del plan (puro, sin acceso a la base).
 *
 * Entrada: estado leído de dim_* (actividad, cargos, concursos, etc.) y el mapeo MSGC oficial
 * (dim_mapeo_cargo, fuente 'nominal'). Salida: un único plan consistente old -> new.
 *
 * Por qué no hace falta un código temporal: la renumeración cambia dim_actividad_hechos.codigo_cargo
 * (que no es único; solo es único un ocupante abierto por id_sial_rol) y, en dim_cargos, solo columnas
 * de datos (la clave codigo_cargo no cambia). Los códigos "corridos" (A->B y B->A) se resuelven porque
 * todo se calcula sobre la foto original y se aplica en un solo UPDATE por tabla.
 *
 * Qué sigue al ocupante cuando pasa del cargo X (código viejo) al cargo N (código del mapeo):
 *  - la cadena de retención (tipo_origen, cargo_retenido_codigo, cargo_base_codigo, periodo_*, renovación)
 *    se copia de la fila X a la fila N (la fuente de alertas de vencimiento es dim_cargos.periodo_hasta);
 *  - efector y codigo_registro de N se alinean con dim_puestos del ocupante (si difieren, se copian);
 *  - tipo_cargo_id y especialidad_id de N se alinean con la especialidad del puesto del ocupante (decisión de
 *    Jorge): dim_puestos guarda el nombre, se resuelve contra dim_especialidades de la carrera del puesto; si el
 *    nombre no se resuelve de forma única, el cargo no cambia y el caso se lista;
 *  - la repartición de X se copia a N si difiere (dim_cargos_reparticion);
 *  - sub_estado y modalidad se recalculan por ocupación y prefijo.
 * Sin origen (el ocupante viene de un código nulo, de carrera o inexistente, o X no tiene fila): lo que N tenía
 * de su ocupante anterior (retención y repartición) se limpia; no queda nada huérfano. Se informa cuántos casos.
 * Si un cargo queda vacío con retención que nadie recibió, el apply se detiene.
 */

export interface Actividad {
  id: number
  idSialRol: string
  cuil: string | null
  codigo: string | null
  desde: string | null
  hasta: string | null
}
export type CargoRow = Record<string, unknown> & { codigo_cargo: string }
export interface Concurso {
  id: string
  tipo: string
  estado: string
  codigo: string | null
  idSialRolBaja: string | null
  /** motivo_origen del concurso (p. ej. retencion_de_cargo) */
  motivo?: string | null
  ceetps: boolean
  efector: string | null
  registro: string | null
  tipoCargoId: number | null
  especialidadId: number | null
}
export interface Estado {
  actividades: Actividad[]
  cargos: CargoRow[]
  concursos: Concurso[]
  /** id_sial_rol -> códigos distintos del mapeo nominal */
  mapeo: Map<string, string[]>
  reparticion: Map<string, string>
  puestos: Map<string, { efector: string | null; registro: string | null; especialidad?: string | null }>
  /** dim_especialidades: id -> nombre (para comparar con la especialidad del puesto) */
  especialidades?: Map<number, { nombre: string; tipoCargoId: number; registro: string }>
  etiquetasPorCargo: Map<string, number>
  incidenciasPorCodigo: Map<string, number>
  transferenciasPorCodigo: Map<string, number>
  /** dim_ceetps_jefatura_base (jefatura -> base); undefined si la tabla todavía no existe (migración sin aplicar) */
  vinculos?: Map<string, { base: string; idSialRol: string }>
}

export const TIPOS = {
  carrera: 'sistema tiene la carrera, no un codigo',
  sinCodigo: 'sistema sin codigo',
  prefijo: 'mismo prefijo, otro numero',
  numero: 'mismo numero, otro prefijo',
  distinto: 'distinto',
} as const

/** Columnas de dim_cargos que se alinean con dim_puestos del nuevo ocupante (más sub_estado y modalidad, que se recalculan). */
export const COLS_PUESTO = ['efector', 'codigo_registro', 'tipo_cargo_id', 'especialidad_id'] as const
/** Cadena de retención: acompaña al ocupante (se copia de X a N); los códigos que contiene se remapean. */
export const COLS_RETENCION = [
  'tipo_origen', 'cargo_retenido_codigo', 'cargo_base_codigo', 'periodo_desde', 'periodo_hasta',
  'periodo_renovado', 'fecha_renovacion', 'doc_renovacion',
] as const
export const COLS_REFS = ['cargo_retenido_codigo', 'cargo_base_codigo'] as const
/** Solo cambia en los cargos de doble cargo CEETPS (quedan Vigente). */
export const COLS_FORZADAS = ['estado'] as const
export const COLS_CARGO = [...COLS_PUESTO, ...COLS_RETENCION, 'sub_estado', 'modalidad', ...COLS_FORZADAS] as const

/** Nombre normalizado para comparar especialidades (dim_puestos las guarda en minúscula y sin tildes). */
export const normNombre = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const prefijo = (c: string) => c.replace(/-\d+$/, '')
const numero = (c: string) => c.match(/(\d+)$/)?.[1]

export function tipoDiferencia(sistema: string | null, mapeo: string): string {
  if (sistema === null || sistema === '') return TIPOS.sinCodigo
  if (/^\d+$/.test(sistema)) return TIPOS.carrera
  if (prefijo(sistema) === prefijo(mapeo)) return TIPOS.prefijo
  const n = numero(sistema)
  if (n !== undefined && n === numero(mapeo)) return TIPOS.numero
  return TIPOS.distinto
}
/** Jefaturas CEETPS/EG (-J-, no CPH): no se concursan. Las jefaturas CPH sí. */
export const esJefaturaNoCph = (c: string) => !/^(R-)?CPH-/.test(c) && /-J-/.test(c)
export const modalidadDe = (codigo: string) => (/^(R-)?CPH-G-/.test(codigo) ? 'POU' : 'POF')
export const esAbierta = (a: Actividad) => a.hasta === null
/** Cargos CEETPS ENF con concursos abiertos duplicados conocidos (esperan pasar a ENF-ATP). */
export const CEETPS_ENF_CONOCIDOS = 37
export const config = { ceetpsEnf: CEETPS_ENF_CONOCIDOS }
export const esConcursoAbierto = (c: Concurso) => c.estado !== 'finalizado'

export type Decision = 'renumera' | 'igual' | 'sin mapeo' | 'excluida' | 'bloqueada'
export interface ItemActividad {
  a: Actividad
  mapeo: string | null
  tipo: string | null
  decision: Decision
  motivo: string
  nuevo: string | null
  /** id_sial_rol con dos códigos (jefatura + base): no copia atributos de puesto ni entra al mapa de códigos */
  doble?: boolean
}
export interface Doble {
  idSialRol: string
  familia: 'CEETPS' | 'CPH' | 'no encaja'
  jefe: string | null
  base: string | null
  codigos: string[]
  codigoActual: string | null
  abierta: boolean
  propuesta: string
  problema: string
  /** escalafón general (EG-J): no gestionado, se designa. La actividad lleva el EG-J; el EG- base del mapeo se ignora (sin vínculo, sin Ocupado) */
  eg?: boolean
  /** SGAII-J: pendiente de confirmar con Jorge si tiene doble cargo; se trata como CEETPS y se lista aparte */
  sgaii?: boolean
}

export interface CambioCargo {
  codigo: string
  antes: CargoRow
  despues: CargoRow
  columnas: string[]
  origen: string | null
  motivo: string
}
export interface CambioConcurso {
  id: string
  tipo: string
  estado: string
  antes: string
  despues: string
  regla: 'baja' | 'codigo'
  /** atributos del cargo destino con los que el concurso queda coherente */
  efector: string | null
  registro: string | null
  tipoCargoId: number | null
  especialidadId: number | null
  atributosCambian: boolean
}
export interface Medicion {
  /** actividades abiertas que entran a un cargo N (sin doble cargo) */
  entran: number
  /** de esas, con fila del código viejo X en dim_cargos */
  conOrigen: number
  retencionIgual: number
  retencionMovida: number
  retencionSinOrigen: number
  efectorCopiado: number
  registroCopiado: number
  tipoCargoDifiereDeX: number
  especialidadDifiereDeX: number
  /** N sin tipo o especialidad cuando X la tiene */
  nSinTipoOEspecialidad: number
  /** especialidad de N (por nombre) distinta de la del puesto del ocupante (o N sin especialidad y el puesto con) */
  especialidadDifierePuesto: number
  especialidadPuestoComparadas: number
  /** de esas, alineadas (resolución única en dim_especialidades) */
  especialidadAlineada: number
  tipoAlineado: number
  /** no se pudo alinear: el cargo no cambia y el caso se lista */
  especialidadSinResolver: { codigo: string; idSialRol: string; cargo: string; puesto: string; motivo: string }[]
  reparticionMovida: number
  /** N sin origen: retención/repartición del ocupante anterior limpiadas */
  retencionSinOrigenNoVacia: number
  /** de esas, retención que no viajó a ningún otro cargo (se pierde por limpieza) */
  retencionSinOrigenNoViajo: number
  reparticionLimpiada: number
  /** cargos que quedan vacíos con retención que nadie recibe */
  retencionPerdida: string[]
}
export interface Plan {
  items: ItemActividad[]
  /** actividad.id -> código nuevo */
  moves: Map<number, string>
  /** código viejo -> nuevo (por ocupante abierto; si no hay, por ocupante cerrado con destino único) */
  codeMap: Map<string, string>
  excluidasIds: Set<number>
  cargos: CambioCargo[]
  codigosTocados: Set<string>
  /** cargo cuyo efector/carrera no coincide con el puesto (dim_puestos) del nuevo ocupante: para revisar */
  incoherentes: { codigo: string; idSialRol: string; cargo: string; puesto: string }[]
  /** reparticion null = se elimina la fila de dim_cargos_reparticion del cargo */
  reparticion: { codigo: string; reparticion: string | null; antes: string | null }[]
  /** cargos que reciben un ocupante (para el control de coherencia de atributos) */
  entrantes: Set<string>
  /** códigos viejos con más de un destino (o sin destino aplicable): sus referencias no se remapean */
  refsSinDestino: { viejo: string; destinos: string[]; incidencias: number; transferencias: number; concursos: number }[]
  medicion: Medicion
  concursos: CambioConcurso[]
  /** concursos abiertos hoy sobre jefaturas no CPH (se informan, no se tocan) */
  concursosEnJefatura: Concurso[]
  concursosDescartados: { id: string; codigo: string; propuesto: string; regla: string; motivo: string }[]
  concursosCongelados: Set<string>
  codigosCongelados: Set<string>
  duplicadosAbiertosResiduales: Map<string, number[]>
  dobles: Doble[]
  /** códigos (jefatura y base) de CEETPS con doble cargo que deben quedar Vigente + Ocupado */
  codigosDobles: Set<string>
  incidencias: { viejo: string; nuevo: string; n: number }[]
  transferencias: { viejo: string; nuevo: string; n: number }[]
  etiquetasAfectadas: number
  /** vínculos jefatura <-> base CEETPS que el apply escribe en dim_ceetps_jefatura_base */
  vinculosCeetps: { jefe: string; base: string; idSialRol: string }[]
  /** concursos con id_sial_rol_baja cuya actividad quedó bloqueada/excluida (o sin actividad verificable): no se mueven */
  concursosBajaSinMover: { id: string; codigo: string; idSialRolBaja: string; decision: string; propuesto: string }[]
  /** concursos de retención de cargo: siguen al cargo R- reemplazante por su propio código, nunca por la baja del titular */
  concursosRetencion: number
}

const familiaDe = (c: string) => (/^(R-)?CPH-/.test(c) ? 'CPH' : 'CEETPS')
function clasificarDoble(a: Actividad, cods: string[]): Doble {
  const fams = new Set(cods.map(familiaDe))
  const base: Doble = { idSialRol: a.idSialRol, familia: 'no encaja', jefe: null, base: null, codigos: cods, codigoActual: a.codigo, abierta: esAbierta(a), propuesta: '', problema: '' }
  if (cods.length !== 2 || fams.size !== 1) return { ...base, problema: `${cods.length} códigos de familias ${[...fams].join('/')}` }
  const familia = [...fams][0] as 'CEETPS' | 'CPH'
  if (familia === 'CPH')
    return {
      ...base, familia,
      propuesta: 'un solo cargo vigente; el otro queda retenido (cargo_retenido_codigo / cargo_base_codigo). Definir cuál es el vigente',
      problema: 'sin regla para elegir el vigente',
    }
  const js = cods.filter((c) => /-J-/.test(c))
  if (js.length !== 1) return { ...base, problema: `CEETPS sin exactamente un código de jefatura (-J-): ${cods.join(' | ')}` }
  const jefe = js[0]!
  const b = cods.find((c) => c !== jefe)!
  if (/^EG-J-/.test(jefe))
    return { ...base, familia, jefe, base: b, eg: true, propuesta: `escalafón general: la actividad lleva ${jefe}; el base ${b} del mapeo se ignora (EG no se concursa ni tiene cargo base)`, problema: '' }
  return {
    ...base, sgaii: /^SGAII-J-/.test(jefe), familia, jefe, base: b,
    propuesta: `base ${b} Vigente+Ocupado sin segunda actividad; en ${jefe} cargo_base_codigo=${b} (la ocupación del base es la del ocupante abierto del cargo que lo referencia como base)`,
    problema: '',
  }
}

export function calcularPlan(e: Estado): Plan {
  const cargosPorCodigo = new Map(e.cargos.map((c) => [c.codigo_cargo, c]))
  const items: ItemActividad[] = []
  const doblePorId = new Map<string, Doble>()

  // 1) clasificación de cada actividad contra el mapeo
  for (const a of e.actividades) {
    const cods = e.mapeo.get(a.idSialRol)
    let it: ItemActividad
    if (!cods) it = { a, mapeo: null, tipo: null, decision: 'sin mapeo', motivo: 'el id_sial_rol no figura en el mapeo', nuevo: null }
    else if (cods.length > 1) {
      const d = clasificarDoble(a, cods)
      if (esAbierta(a) || !doblePorId.has(a.idSialRol)) doblePorId.set(a.idSialRol, d)
      const m = cods.join(' | ')
      if (d.familia === 'CEETPS' && d.jefe && d.base) {
        if (a.codigo === d.jefe) it = { a, mapeo: m, tipo: null, decision: 'igual', motivo: 'doble cargo CEETPS: ya lleva la jefatura', nuevo: null, doble: true }
        else if (!cargosPorCodigo.has(d.jefe) || (!d.eg && !cargosPorCodigo.has(d.base)))
          it = { a, mapeo: m, tipo: tipoDiferencia(a.codigo, d.jefe), decision: 'excluida', motivo: d.eg ? 'EG: la jefatura no existe en dim_cargos' : 'doble cargo CEETPS: falta jefatura o base en dim_cargos', nuevo: null, doble: true }
        else it = { a, mapeo: m, tipo: tipoDiferencia(a.codigo, d.jefe), decision: 'renumera', motivo: 'doble cargo CEETPS: la actividad lleva la jefatura', nuevo: d.jefe, doble: true }
      } else if (a.codigo !== null && cods.includes(a.codigo))
        it = { a, mapeo: m, tipo: null, decision: 'igual', motivo: `doble cargo ${d.familia}: se deja como está`, nuevo: null, doble: true }
      else
        it = {
          a, mapeo: m, tipo: tipoDiferencia(a.codigo, cods[0]!), decision: 'excluida', nuevo: null, doble: true,
          motivo: d.familia === 'CPH' ? 'CPH con dos códigos: falta definir cuál es el vigente' : 'doble cargo que no encaja en la regla',
        }
    } else {
      const m = cods[0]!
      if (a.codigo === m) it = { a, mapeo: m, tipo: null, decision: 'igual', motivo: '', nuevo: null }
      else if (!cargosPorCodigo.has(m))
        it = { a, mapeo: m, tipo: tipoDiferencia(a.codigo, m), decision: 'excluida', motivo: 'el código del mapeo no existe en dim_cargos (no se inventan cargos)', nuevo: null }
      else it = { a, mapeo: m, tipo: tipoDiferencia(a.codigo, m), decision: 'renumera', motivo: '', nuevo: m }
    }
    items.push(it)
  }
  const dobles = [...doblePorId.values()]
  for (const d of dobles) if (d.eg && !cargosPorCodigo.has(d.jefe!)) d.problema = `EG: la jefatura ${d.jefe} no existe en dim_cargos`
  const itemPorId = new Map(items.map((i) => [i.a.id, i]))

  // 2) ocupantes abiertos: ningún cargo puede quedar con dos. Punto fijo: si el destino lo sigue ocupando
  //    alguien que no se mueve, la actividad entrante se bloquea (y su código viejo pasa a estar ocupado).
  const razonFijo = (a: Actividad): string => {
    const it = itemPorId.get(a.id)!
    if (it.decision === 'bloqueada') return 'bloqueado en cadena'
    if (it.decision === 'excluida') return 'excluido (' + it.motivo + ')'
    if (it.decision === 'sin mapeo') return 'sin mapeo'
    return 'ya tiene ese código'
  }
  for (let cambio = true; cambio; ) {
    cambio = false
    const ocup = new Map<string, { fijos: Actividad[]; entran: ItemActividad[] }>()
    const slot = (c: string) => ocup.get(c) ?? ocup.set(c, { fijos: [], entran: [] }).get(c)!
    for (const it of items) {
      if (!esAbierta(it.a)) continue
      if (it.decision === 'renumera') slot(it.nuevo!).entran.push(it)
      else if (it.a.codigo) slot(it.a.codigo).fijos.push(it.a)
    }
    for (const [codigo, o] of ocup) {
      if (o.entran.length === 0 || o.fijos.length + o.entran.length < 2) continue
      for (const it of o.entran) {
        const quien = o.fijos.map((f) => `${f.idSialRol} [${razonFijo(f)}]`).join('; ') || 'otra actividad que entra al mismo código'
        it.decision = 'bloqueada'
        it.motivo = `el cargo ${codigo} sigue ocupado por ${quien}`
        it.nuevo = null
        cambio = true
      }
    }
  }
  // las cerradas siguen a su actividad abierta: un id_sial_rol no queda con dos códigos
  const idsBloqueados = new Set(items.filter((i) => esAbierta(i.a) && i.decision === 'bloqueada').map((i) => i.a.idSialRol))
  for (const it of items)
    if (!esAbierta(it.a) && it.decision === 'renumera' && idsBloqueados.has(it.a.idSialRol)) {
      it.decision = 'bloqueada'
      it.motivo = 'sigue a su actividad abierta bloqueada'
      it.nuevo = null
    }

  const moves = new Map<number, string>()
  for (const it of items) if (it.decision === 'renumera') moves.set(it.a.id, it.nuevo!)
  const excluidasIds = new Set(items.filter((i) => i.decision === 'excluida' || i.decision === 'bloqueada').map((i) => i.a.id))

  // 3) mapa de códigos viejo -> nuevo
  const codeMap = new Map<string, string>()
  const destinos = (abiertas: boolean) => {
    const d = new Map<string, Set<string>>()
    for (const it of items)
      if (it.decision === 'renumera' && !it.doble && it.a.codigo && /\D/.test(it.a.codigo) && esAbierta(it.a) === abiertas)
        (d.get(it.a.codigo) ?? d.set(it.a.codigo, new Set()).get(it.a.codigo)!).add(it.nuevo!)
    return d
  }
  const ocupaFijo = (codigo: string) => items.some((i) => esAbierta(i.a) && i.a.codigo === codigo && i.decision !== 'renumera')
  for (const [v, s] of destinos(true)) if (s.size === 1) codeMap.set(v, [...s][0]!)
  for (const [v, s] of destinos(false)) if (s.size === 1 && !codeMap.has(v) && !ocupaFijo(v)) codeMap.set(v, [...s][0]!)

  // 4) dim_cargos: el cargo N recibe los atributos del puesto del nuevo ocupante (los que tenía en su código viejo)
  const incoming = new Map<string, ItemActividad>()
  const viejosAbiertos = new Set<string>()
  for (const it of items)
    if (it.decision === 'renumera' && esAbierta(it.a)) {
      if (!it.doble) incoming.set(it.nuevo!, it)
      if (it.a.codigo) viejosAbiertos.add(it.a.codigo)
    }
  const ocupantesDespues = new Map<string, number>()
  for (const it of items)
    if (esAbierta(it.a)) {
      const c = it.decision === 'renumera' ? it.nuevo! : it.a.codigo
      if (c) ocupantesDespues.set(c, (ocupantesDespues.get(c) ?? 0) + 1)
    }
  const finalAbiertos = new Map<string, number[]>()
  for (const it of items)
    if (esAbierta(it.a)) {
      const c = it.decision === 'renumera' ? it.nuevo! : it.a.codigo
      if (c && /\D/.test(c)) (finalAbiertos.get(c) ?? finalAbiertos.set(c, []).get(c)!).push(it.a.id)
    }
  // base de un doble cargo ocupado por OTRA persona tras el plan: no encaja
  const idPorAct = new Map(items.map((i) => [i.a.id, i.a.idSialRol]))
  for (const d of dobles)
    if (d.familia === 'CEETPS' && d.base && !d.eg) {
      const otro = (finalAbiertos.get(d.base) ?? []).map((id) => idPorAct.get(id)!).find((x) => x !== d.idSialRol)
      d.problema = otro ? `el cargo base ${d.base} lo ocupa otra persona (${otro})` : !cargosPorCodigo.has(d.base) || !cargosPorCodigo.has(d.jefe!) ? 'falta jefatura o base en dim_cargos' : ''
    }
  // doble cargo CEETPS con actividad abierta: jefatura y base quedan Vigente + Ocupado
  const codigosDobles = new Set<string>()
  for (const d of dobles)
    if (d.familia === 'CEETPS' && d.jefe && d.base && !d.eg && d.abierta && !d.problema) {
      const it = items.find((i) => i.a.idSialRol === d.idSialRol && esAbierta(i.a))
      if (it && it.decision !== 'excluida' && it.decision !== 'bloqueada') {
        codigosDobles.add(d.jefe)
        codigosDobles.add(d.base)
      }
    }
  const remapRef = (v: unknown) => (typeof v === 'string' && codeMap.has(v) ? codeMap.get(v)! : v)
  const cargos: CambioCargo[] = []
  const incoherentes: Plan['incoherentes'] = []
  const codigosTocados = new Set<string>()
  const reparticion: Plan['reparticion'] = []
  const med: Medicion = {
    entran: 0, conOrigen: 0, retencionIgual: 0, retencionMovida: 0, retencionSinOrigen: 0, efectorCopiado: 0, registroCopiado: 0,
    tipoCargoDifiereDeX: 0, especialidadDifiereDeX: 0, nSinTipoOEspecialidad: 0, especialidadDifierePuesto: 0, especialidadPuestoComparadas: 0, especialidadAlineada: 0, tipoAlineado: 0, especialidadSinResolver: [],
    reparticionMovida: 0, retencionSinOrigenNoVacia: 0, retencionSinOrigenNoViajo: 0, reparticionLimpiada: 0, retencionPerdida: [],
  }
  const vacia = (c: CargoRow) => COLS_RETENCION.every((k) => (k === 'periodo_renovado' ? !c[k] : c[k] == null))
  // códigos viejos cuyo ocupante abierto se mudó a un cargo N con fila propia: la retención de X viaja a N
  const viajaDesde = new Set<string>()
  for (const it of incoming.values()) if (it.a.codigo && it.a.codigo !== it.nuevo && cargosPorCodigo.has(it.a.codigo)) viajaDesde.add(it.a.codigo)
  for (const c of e.cargos) {
    const entra = incoming.get(c.codigo_cargo)
    const forzado = codigosDobles.has(c.codigo_cargo)
    const sale = viejosAbiertos.has(c.codigo_cargo) && !entra && !ocupantesDespues.get(c.codigo_cargo) && !forzado
    const d: CargoRow = { ...c }
    const origen: string | null = null
    let motivo = ''
    if (entra) {
      codigosTocados.add(c.codigo_cargo)
      med.entran++
      const pu = e.puestos.get(entra.a.idSialRol)
      // atributos del puesto: dim_puestos del ocupante manda (efector, carrera)
      if (pu?.efector && pu.efector !== c.efector) { d.efector = pu.efector; med.efectorCopiado++ }
      if (pu?.registro && pu.registro !== c.codigo_registro) { d.codigo_registro = pu.registro; med.registroCopiado++ }
      if (d.efector !== c.efector || d.codigo_registro !== c.codigo_registro)
        incoherentes.push({ codigo: c.codigo_cargo, idSialRol: entra.a.idSialRol, cargo: `${c.efector ?? ''} / ${c.codigo_registro ?? ''}`, puesto: `${pu?.efector ?? ''} / ${pu?.registro ?? ''}` })
      if (pu?.especialidad) {
        med.especialidadPuestoComparadas++
        const nom = normNombre(pu.especialidad)
        const actual = c.especialidad_id != null ? e.especialidades?.get(c.especialidad_id as number) : undefined
        if (actual && normNombre(actual.nombre) === nom && actual.tipoCargoId !== c.tipo_cargo_id) {
          // misma especialidad pero el tipo del cargo no es el de esa especialidad
          d.tipo_cargo_id = actual.tipoCargoId
          med.tipoAlineado++
        } else if (!actual || normNombre(actual.nombre) !== nom) {
          med.especialidadDifierePuesto++
          const cands = [...(e.especialidades ?? [])].filter(([, v]) => normNombre(v.nombre) === nom && (!d.codigo_registro || v.registro === d.codigo_registro))
          const porTipo = cands.filter(([, v]) => v.tipoCargoId === c.tipo_cargo_id)
          const elegido = cands.length === 1 ? cands[0] : porTipo.length === 1 ? porTipo[0] : undefined
          if (elegido) {
            d.especialidad_id = elegido[0]
            med.especialidadAlineada++
            if (d.tipo_cargo_id !== elegido[1].tipoCargoId) { d.tipo_cargo_id = elegido[1].tipoCargoId; med.tipoAlineado++ }
          } else
            med.especialidadSinResolver.push({
              codigo: c.codigo_cargo, idSialRol: entra.a.idSialRol, cargo: actual?.nombre ?? '', puesto: pu.especialidad,
              motivo: cands.length ? `${cands.length} especialidades con ese nombre en la carrera` : 'el nombre no existe en dim_especialidades para la carrera',
            })
        }
      }
      // retención y repartición viajan con el ocupante desde la fila X de su código viejo
      const x = entra.a.codigo && entra.a.codigo !== c.codigo_cargo ? cargosPorCodigo.get(entra.a.codigo) : undefined
      if (x) {
        med.conOrigen++
        if (x.tipo_cargo_id != null && c.tipo_cargo_id != null && x.tipo_cargo_id !== c.tipo_cargo_id) med.tipoCargoDifiereDeX++
        if (x.especialidad_id != null && c.especialidad_id != null && x.especialidad_id !== c.especialidad_id) med.especialidadDifiereDeX++
        if ((x.tipo_cargo_id != null && c.tipo_cargo_id == null) || (x.especialidad_id != null && c.especialidad_id == null)) med.nSinTipoOEspecialidad++
        if (COLS_RETENCION.every((k) => igual(k === 'cargo_retenido_codigo' || k === 'cargo_base_codigo' ? remapRef(x[k]) : x[k], c[k]))) med.retencionIgual++
        else {
          med.retencionMovida++
          for (const k of COLS_RETENCION) d[k] = x[k] ?? (k === 'periodo_renovado' ? false : null)
        }
        const rx = e.reparticion.get(x.codigo_cargo)
        const rn = e.reparticion.get(c.codigo_cargo)
        if (rx && rx !== rn) {
          med.reparticionMovida++
          reparticion.push({ codigo: c.codigo_cargo, reparticion: rx, antes: rn ?? null })
        } else if (!rx && rn) {
          med.reparticionLimpiada++
          reparticion.push({ codigo: c.codigo_cargo, reparticion: null, antes: rn })
        }
      } else if (entra.a.codigo !== c.codigo_cargo) {
        // sin origen: lo que N conserva era de su ocupante anterior (que viajó a otro cargo): se limpia
        med.retencionSinOrigen++
        if (!vacia(c)) {
          med.retencionSinOrigenNoVacia++
          if (!viajaDesde.has(c.codigo_cargo)) med.retencionSinOrigenNoViajo++
          for (const k of COLS_RETENCION) d[k] = k === 'periodo_renovado' ? false : null
        }
        const rn = e.reparticion.get(c.codigo_cargo)
        if (rn) {
          med.reparticionLimpiada++
          reparticion.push({ codigo: c.codigo_cargo, reparticion: null, antes: rn })
        }
      }
      motivo = `ocupante ${entra.a.idSialRol}`
      d.sub_estado = 'Ocupado'
    } else if (sale) {
      codigosTocados.add(c.codigo_cargo)
      if (!vacia(c) && !viajaDesde.has(c.codigo_cargo)) med.retencionPerdida.push(c.codigo_cargo)
      for (const k of COLS_RETENCION) d[k] = k === 'periodo_renovado' ? false : null
      d.sub_estado = 'Vacante'
      motivo = 'quedó sin ocupante abierto'
      const rv = e.reparticion.get(c.codigo_cargo)
      if (rv) {
        med.reparticionLimpiada++
        reparticion.push({ codigo: c.codigo_cargo, reparticion: null, antes: rv })
      }
    }
    if (forzado) {
      codigosTocados.add(c.codigo_cargo)
      d.sub_estado = 'Ocupado'
      d.estado = 'Vigente'
      motivo = (motivo ? motivo + '; ' : '') + 'doble cargo CEETPS (jefatura + base): Vigente y Ocupado por la misma persona'
    }
    if (entra || sale || forzado) d.modalidad = modalidadDe(c.codigo_cargo)
    for (const k of COLS_REFS) d[k] = remapRef(d[k]) ?? null
    const columnas = COLS_CARGO.filter((k) => !igual(c[k], d[k]))
    if (columnas.length) cargos.push({ codigo: c.codigo_cargo, antes: c, despues: d, columnas: [...columnas], origen, motivo: motivo || 'referencia de retención remapeada' })
  }
  const cargoFinal = new Map(e.cargos.map((c) => [c.codigo_cargo, c]))
  for (const c of cargos) cargoFinal.set(c.codigo, c.despues)
  let etiquetasAfectadas = 0
  for (const k of codigosTocados) etiquetasAfectadas += e.etiquetasPorCargo.get(k) ?? 0

  // 5) concursos: el concurso sigue al cargo. Regla 1: la baja (id_sial_rol_baja) con código único del mapeo.
  //    Regla 2: el código viejo tiene un destino único. Los 37 CEETPS ENF duplicados conocidos no se tocan.
  const concursosCongelados = new Set<string>()
  const codigosCongelados = new Set<string>()
  const grupo = new Map<string, Concurso[]>()
  for (const c of e.concursos) if (c.codigo && esConcursoAbierto(c)) (grupo.get(c.codigo) ?? grupo.set(c.codigo, []).get(c.codigo)!).push(c)
  for (const [k, g] of grupo)
    if (g.length > 1 && g.every((c) => c.ceetps && k.startsWith('ENF-'))) {
      codigosCongelados.add(k)
      for (const c of g) concursosCongelados.add(c.id)
    }
  const noJefatura: Plan['concursosDescartados'] = []
  // la regla por baja solo vale si todas las actividades de ese id_sial_rol quedaron 'renumera' o 'igual'
  const itemsPorRol = new Map<string, ItemActividad[]>()
  for (const it of items) (itemsPorRol.get(it.a.idSialRol) ?? itemsPorRol.set(it.a.idSialRol, []).get(it.a.idSialRol)!).push(it)
  const bajaVerificada = (rol: string, destino: string) => {
    const its = itemsPorRol.get(rol)
    return !!its && its.length > 0 && its.every((i) => !i.doble && (i.decision === 'renumera' || i.decision === 'igual') && (i.nuevo ?? i.a.codigo) === destino)
  }
  const concursosBajaSinMover: Plan['concursosBajaSinMover'] = []
  let concursosRetencion = 0
  const propuesta = new Map<string, { nuevo: string; regla: 'baja' | 'codigo' }>()
  for (const c of e.concursos) {
    if (!c.codigo || concursosCongelados.has(c.id)) continue
    const mb = c.idSialRolBaja ? e.mapeo.get(c.idSialRolBaja) : undefined
    const esRetencion = c.motivo === 'retencion_de_cargo'
    if (esRetencion) concursosRetencion++
    let porBaja = !esRetencion && mb && mb.length === 1 && cargosPorCodigo.has(mb[0]!) ? mb[0]! : undefined
    if (porBaja && !bajaVerificada(c.idSialRolBaja!, porBaja)) {
      if (c.codigo !== porBaja && esConcursoAbierto(c)) {
        const its = itemsPorRol.get(c.idSialRolBaja!) ?? []
        concursosBajaSinMover.push({ id: c.id, codigo: c.codigo, idSialRolBaja: c.idSialRolBaja!, propuesto: porBaja, decision: its.length ? [...new Set(its.map((i) => i.decision))].join('/') : 'sin actividad' })
      }
      porBaja = undefined
    }
    const nuevo = porBaja ?? codeMap.get(c.codigo)
    if (nuevo && esJefaturaNoCph(nuevo) && !esJefaturaNoCph(c.codigo)) {
      noJefatura.push({ id: c.id, codigo: c.codigo, propuesto: nuevo, regla: porBaja ? 'baja' : 'codigo', motivo: 'el destino es una jefatura CEETPS/EG: no se concursa' })
      continue
    }
    if (nuevo && nuevo !== c.codigo) propuesta.set(c.id, { nuevo, regla: porBaja ? 'baja' : 'codigo' })
  }
  const concursosDescartados: Plan['concursosDescartados'] = [...noJefatura]
  const porId = new Map(e.concursos.map((c) => [c.id, c]))
  for (let cambio = true; cambio; ) {
    cambio = false
    const g = new Map<string, Concurso[]>()
    for (const c of e.concursos) {
      const k = propuesta.get(c.id)?.nuevo ?? c.codigo
      if (k && esConcursoAbierto(c) && !codigosCongelados.has(k)) (g.get(k) ?? g.set(k, []).get(k)!).push(c)
    }
    for (const [k, m] of g) {
      if (m.length < 2) continue
      const movidos = m.filter((c) => propuesta.has(c.id))
      if (!movidos.length) continue
      let descartar = movidos
      if (movidos.length === m.length) {
        const porBaja = movidos.filter((c) => propuesta.get(c.id)!.regla === 'baja')
        if (porBaja.length === 1) descartar = movidos.filter((c) => c !== porBaja[0])
      }
      for (const c of descartar) {
        const p = propuesta.get(c.id)!
        concursosDescartados.push({ id: c.id, codigo: c.codigo!, propuesto: p.nuevo, regla: p.regla, motivo: `dejaría ${m.length} concursos abiertos en ${k}` })
        propuesta.delete(c.id)
        cambio = true
      }
    }
  }
  const concursos: CambioConcurso[] = [...propuesta].map(([id, p]) => {
    const c = porId.get(id)!
    const dest = cargoFinal.get(p.nuevo)
    const efector = (dest?.efector as string | null | undefined) ?? null
    const registro = (dest?.codigo_registro as string | null | undefined) ?? null
    const tipoCargoId = (dest?.tipo_cargo_id as number | null | undefined) ?? null
    const especialidadId = (dest?.especialidad_id as number | null | undefined) ?? null
    const atributosCambian = (!!efector && efector !== c.efector) || (!!registro && registro !== c.registro) ||
      (tipoCargoId !== null && tipoCargoId !== c.tipoCargoId) || (especialidadId !== null && especialidadId !== c.especialidadId)
    return { id, tipo: c.tipo, estado: c.estado, antes: c.codigo!, despues: p.nuevo, regla: p.regla, efector, registro, tipoCargoId, especialidadId, atributosCambian }
  })

  // 6) referencias por texto que siguen al cargo (por código viejo)
  const contar = (m: Map<string, number>) =>
    [...m].filter(([v]) => codeMap.has(v)).map(([viejo, n]) => ({ viejo, nuevo: codeMap.get(viejo)!, n }))

  // 6b) referencias de códigos que se mueven pero sin destino único: no se remapean, se cuentan y listan
  const destPorViejo = new Map<string, Set<string>>()
  for (const it of items)
    if (it.decision === 'renumera' && !it.doble && it.a.codigo && /\D/.test(it.a.codigo))
      (destPorViejo.get(it.a.codigo) ?? destPorViejo.set(it.a.codigo, new Set()).get(it.a.codigo)!).add(it.nuevo!)
  const refsSinDestino: Plan['refsSinDestino'] = []
  for (const [viejo, ds] of destPorViejo) {
    if (codeMap.has(viejo)) continue
    const incidencias = e.incidenciasPorCodigo.get(viejo) ?? 0
    const transferencias = e.transferenciasPorCodigo.get(viejo) ?? 0
    const concursos = e.concursos.filter((c) => c.codigo === viejo && !propuesta.has(c.id) && !concursosCongelados.has(c.id)).length
    if (incidencias + transferencias + concursos > 0) refsSinDestino.push({ viejo, destinos: [...ds].sort(), incidencias, transferencias, concursos })
  }

  const vinculosCeetps = dobles
    .filter((d) => d.familia === 'CEETPS' && d.jefe && d.base && codigosDobles.has(d.jefe))
    .map((d) => ({ jefe: d.jefe!, base: d.base!, idSialRol: d.idSialRol }))
  // 7) duplicados abiertos que quedan
  const duplicadosAbiertosResiduales = new Map([...finalAbiertos].filter(([, v]) => v.length > 1))

  return {
    items, moves, codeMap, excluidasIds, cargos, codigosTocados, incoherentes, reparticion, entrantes: new Set(incoming.keys()), refsSinDestino, medicion: med, concursos, concursosDescartados,
    concursosEnJefatura: e.concursos.filter((c) => c.codigo && esConcursoAbierto(c) && esJefaturaNoCph(c.codigo)),
    concursosCongelados, codigosCongelados, duplicadosAbiertosResiduales, dobles, codigosDobles,
    incidencias: contar(e.incidenciasPorCodigo), transferencias: contar(e.transferenciasPorCodigo), etiquetasAfectadas,
    vinculosCeetps, concursosBajaSinMover, concursosRetencion,
  }
}

function igual(a: unknown, b: unknown): boolean {
  const n = (v: unknown) => (v instanceof Date ? v.toISOString() : v ?? null)
  return n(a) === n(b)
}

function remapCont(m: Map<string, number>, codeMap: Map<string, string>): Map<string, number> {
  const out = new Map<string, number>()
  for (const [k, n] of m) { const t = codeMap.get(k) ?? k; out.set(t, (out.get(t) ?? 0) + n) }
  return out
}

/** Aplica el plan sobre una copia del estado (para proyectar el resultado del dry-run). */
export function aplicarEnMemoria(e: Estado, p: Plan): Estado {
  const cambioCargo = new Map(p.cargos.map((c) => [c.codigo, c.despues]))
  const cambioConc = new Map(p.concursos.map((c) => [c.id, c.despues]))
  return {
    ...e,
    actividades: e.actividades.map((a) => (p.moves.has(a.id) ? { ...a, codigo: p.moves.get(a.id)! } : a)),
    cargos: e.cargos.map((c) => cambioCargo.get(c.codigo_cargo) ?? c),
    concursos: e.concursos.map((c) => (cambioConc.has(c.id) ? { ...c, codigo: cambioConc.get(c.id)! } : c)),
    reparticion: new Map([...e.reparticion].filter(([k]) => !p.reparticion.some((r) => r.codigo === k && !r.reparticion)).concat(p.reparticion.filter((r) => r.reparticion).map((r) => [r.codigo, r.reparticion!] as [string, string]))),
    incidenciasPorCodigo: remapCont(e.incidenciasPorCodigo, p.codeMap),
    transferenciasPorCodigo: remapCont(e.transferenciasPorCodigo, p.codeMap),
    vinculos: new Map([...(e.vinculos ?? [])].concat(p.vinculosCeetps.map((v) => [v.jefe, { base: v.base, idSialRol: v.idSialRol }] as [string, { base: string; idSialRol: string }]))),
  }
}

export interface Control { nombre: string; ok: boolean; detalle: string }
/** Consultas de control sobre un estado (proyectado en el dry-run, releído de la base en --apply). */
export function controlar(e: Estado, p: Plan): Control[] {
  const out: Control[] = []
  const cargos = new Map(e.cargos.map((c) => [c.codigo_cargo, c]))
  // 1) actividades que difieren del mapeo, salvo exclusiones explícitas
  const difieren = e.actividades.filter((a) => {
    const m = e.mapeo.get(a.idSialRol)
    return m && m.length === 1 && a.codigo !== m[0] && cargos.has(m[0]!) && !p.excluidasIds.has(a.id)
  })
  out.push({ nombre: 'actividades cuyo código difiere del mapeo (sin exclusiones)', ok: difieren.length === 0, detalle: String(difieren.length) })
  // 2) un solo código por id_sial_rol (entre los que no están excluidos)
  const codigosPorId = new Map<string, Set<string | null>>()
  for (const a of e.actividades) {
    const m = e.mapeo.get(a.idSialRol)
    if (!m || m.length !== 1 || p.excluidasIds.has(a.id) || !cargos.has(m[0]!)) continue
    ;(codigosPorId.get(a.idSialRol) ?? codigosPorId.set(a.idSialRol, new Set()).get(a.idSialRol)!).add(a.codigo)
  }
  const multi = [...codigosPorId.values()].filter((s) => s.size > 1).length
  out.push({ nombre: 'id_sial_rol con más de un código', ok: multi === 0, detalle: String(multi) })
  // 3) cargos con dos ocupantes abiertos: ninguno (sin residuales admitidos)
  const ocup = new Map<string, number>()
  for (const a of e.actividades) if (esAbierta(a) && a.codigo && /\D/.test(a.codigo)) ocup.set(a.codigo, (ocup.get(a.codigo) ?? 0) + 1)
  const dup = [...ocup].filter(([, n]) => n > 1).map(([k]) => k)
  out.push({ nombre: 'cargos con dos ocupantes abiertos', ok: dup.length === 0, detalle: `${dup.length}${dup.length ? ' (' + dup.slice(0, 10).join(', ') + ')' : ''}` })
  // 4) concursos abiertos duplicados por cargo, salvo los CEETPS ENF conocidos
  const cc = new Map<string, number>()
  for (const c of e.concursos) if (c.codigo && esConcursoAbierto(c)) cc.set(c.codigo, (cc.get(c.codigo) ?? 0) + 1)
  const dc = [...cc].filter(([k, n]) => n > 1 && !p.codigosCongelados.has(k))
  out.push({ nombre: 'concursos abiertos duplicados por cargo (salvo CEETPS ENF conocidos)', ok: dc.length === 0, detalle: `${dc.length}` })
  out.push({ nombre: `cargos CEETPS ENF exentos = ${config.ceetpsEnf} conocidos`, ok: p.codigosCongelados.size === config.ceetpsEnf, detalle: String(p.codigosCongelados.size) })
  // 5) cargos tocados: sub_estado y modalidad coherentes con la ocupación
  const malos = [...p.codigosTocados].filter((k) => {
    const c = cargos.get(k)
    if (!c) return true
    const ocupado = (ocup.get(k) ?? 0) > 0 || p.codigosDobles.has(k)
    return (c.sub_estado === 'Ocupado') !== ocupado || c.modalidad !== modalidadDe(k) || (p.codigosDobles.has(k) && c.estado !== 'Vigente')
  })
  out.push({ nombre: 'cargos tocados con sub_estado/modalidad incoherentes', ok: malos.length === 0, detalle: String(malos.length) })
  // 5b) coherencia de atributos: efector, registro y especialidad de cada cargo que recibió ocupante = los del puesto
  const dobleIds = new Set(p.dobles.map((d) => d.idSialRol))
  const sinResolver = new Set(p.medicion.especialidadSinResolver.map((s) => s.codigo))
  const incoh: string[] = []
  for (const a of e.actividades) {
    if (!esAbierta(a) || !a.codigo || !p.entrantes.has(a.codigo) || dobleIds.has(a.idSialRol)) continue
    const c = cargos.get(a.codigo)
    const pu = e.puestos.get(a.idSialRol)
    if (!c || !pu) continue
    const esp = c.especialidad_id != null ? e.especialidades?.get(c.especialidad_id as number) : undefined
    const mal =
      (pu.efector && pu.efector !== c.efector) || (pu.registro && pu.registro !== c.codigo_registro) ||
      (pu.especialidad && !sinResolver.has(a.codigo) && (!esp || normNombre(esp.nombre) !== normNombre(pu.especialidad) || esp.tipoCargoId !== c.tipo_cargo_id))
    if (mal) incoh.push(a.codigo)
  }
  out.push({ nombre: 'cargos con ocupante nuevo cuyo efector/registro/tipo/especialidad no coinciden con el puesto (salvo especialidades sin resolver listadas)', ok: incoh.length === 0, detalle: `${incoh.length}${incoh.length ? ' (' + incoh.slice(0, 10).join(', ') + ')' : ''}` })
  // 6) doble cargo CEETPS: la actividad abierta lleva la jefatura; jefatura y base quedan Vigente + Ocupado
  const okCargo = (k: string) => cargos.get(k)?.sub_estado === 'Ocupado' && cargos.get(k)?.estado === 'Vigente'
  const fallan = p.dobles.filter((d) => {
    if (d.familia !== 'CEETPS' || !d.jefe || !d.base || !p.codigosDobles.has(d.jefe)) return false
    const act = e.actividades.find((a) => a.idSialRol === d.idSialRol && esAbierta(a))
    return !act || act.codigo !== d.jefe || !okCargo(d.jefe) || !okCargo(d.base)
  })
  out.push({ nombre: 'doble cargo CEETPS sin jefatura en la actividad o con cargo no Vigente/Ocupado', ok: fallan.length === 0, detalle: String(fallan.length) })
  // 7) concurso <-> ocupante: el concurso movido por la baja queda en un cargo de esa persona
  const actPorRol = new Map<string, string[]>()
  for (const a of e.actividades) if (a.codigo) (actPorRol.get(a.idSialRol) ?? actPorRol.set(a.idSialRol, []).get(a.idSialRol)!).push(a.codigo)
  const concPost = new Map(e.concursos.map((c) => [c.id, c]))
  const malConc = p.concursos.filter((c) => {
    if (c.regla !== 'baja') return false
    const cp = concPost.get(c.id)
    const cods = cp?.idSialRolBaja ? actPorRol.get(cp.idSialRolBaja) ?? [] : []
    return !cp || !cods.includes(cp.codigo ?? '')
  })
  out.push({ nombre: 'concursos movidos por la baja que no quedaron en el cargo de su ocupante', ok: malConc.length === 0, detalle: `${malConc.length}${malConc.length ? ' (' + malConc.slice(0, 5).map((c) => c.id).join(', ') + ')' : ''}` })
  // 8) referencias por texto
  const repMal = p.reparticion.filter((r) => e.reparticion.get(r.codigo) !== (r.reparticion ?? undefined)).length
  out.push({ nombre: 'repartición de los cargos tocados distinta de la planificada', ok: repMal === 0, detalle: String(repMal) })
  const refMal = p.cargos.filter((c) => (['cargo_retenido_codigo', 'cargo_base_codigo'] as const).some((k) => c.despues[k] && !cargos.has(c.despues[k] as string) && cargos.has(c.antes[k] as string))).length
  out.push({ nombre: 'retenciones remapeadas que apuntan a un cargo inexistente', ok: refMal === 0, detalle: String(refMal) })
  // 9) vínculo jefatura <-> base CEETPS (solo si la tabla existe)
  if (e.vinculos) {
    const sinVinculo = p.vinculosCeetps.filter((v) => e.vinculos!.get(v.jefe)?.base !== v.base || e.vinculos!.get(v.jefe)?.idSialRol !== v.idSialRol).length
    out.push({ nombre: 'dobles CEETPS sin fila en dim_ceetps_jefatura_base', ok: sinVinculo === 0, detalle: String(sinVinculo) })
  }
  // 10) excepciones informadas
  out.push({ nombre: 'actividades excluidas o bloqueadas (informativo; listadas en el CSV de actividades)', ok: true, detalle: String(p.excluidasIds.size) })
  return out
}
