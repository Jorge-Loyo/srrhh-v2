/**
 * Renumeración MSGC (M1/M2/M3/M4): dim_actividad_hechos.codigo_cargo pasa al código del mapeo oficial
 * (dim_mapeo_cargo, fuente 'nominal') en un único proceso consistente, y dim_cargos, concursos y
 * referencias por texto siguen al nuevo ocupante. Solo tablas dim_*.
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/renumerar-msgc.ts            # DRY-RUN (por defecto, solo lectura)
 *   DATABASE_URL=... npx tsx scripts/renumerar-msgc.ts --apply --host=<parte del host>   # escribe (previo OK de Jorge)
 *   DATABASE_URL=... npx tsx scripts/renumerar-msgc.ts --ensayo --host=<...>   # apply completo + controles y ROLLBACK (no deja nada)
 *   --ceetps-enf=N  cantidad esperada de cargos CEETPS ENF con concursos duplicados exentos (default 37); el apply/ensayo se frena si no coincide.
 *   El apply también se frena si hay etiquetas (dim_etiquetas_cargo) en cargos tocados: el script no las mueve (dry-run informa la cifra).
 *   --host es obligatorio con --apply/--ensayo y debe estar contenido en el host de DATABASE_URL (p. ej. ep-crimson-band-ae8ruvia):
 *   evita escribir en una base distinta de la acordada.
 *
 * Dry-run: transacción READ ONLY; deja informe (md + CSV + Excel M4 de proyección) en .agents/backups/.
 * --apply: bloqueo de escritura sobre las tablas afectadas, respaldo CSV (con hora) de las filas afectadas,
 *   UNA transacción para todo el cambio (el estado intermedio rompería la unicidad de ocupantes; todo se
 *   calcula sobre la foto previa), UPDATE por tandas dentro de esa transacción, controles al final con
 *   rollback si alguno falla, y Excel M4 final. Se detiene antes de escribir si quedan ocupantes duplicados,
 *   retención sin receptor, o los CEETPS ENF exentos no son exactamente 37.
 * Qué sigue al ocupante: retención (periodo_hasta incluido), efector/carrera/tipo/especialidad del puesto y
 *   repartición; lo que el cargo destino tenía de su ocupante anterior y no tiene origen se limpia; ver renumerar-msgc.plan.ts.
 * Idempotente: el plan se recalcula contra el estado actual; si ya está renumerado no hay nada que cambiar.
 */
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Prisma, PrismaClient } from '@prisma/client'
import {
  calcularPlan, aplicarEnMemoria, controlar, esAbierta, COLS_CARGO, TIPOS, config,
  type Estado, type Plan, type CargoRow, type Control,
} from './renumerar-msgc.plan.js'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx')
const ensayo = process.argv.includes('--ensayo')
const apply = process.argv.includes('--apply') || ensayo
const ceetpsArg = process.argv.find((a) => a.startsWith('--ceetps-enf='))
if (ceetpsArg) config.ceetpsEnf = Number(ceetpsArg.slice('--ceetps-enf='.length))
if (process.argv.includes('--apply') && ensayo) throw new Error('--apply y --ensayo son excluyentes')
const MIGRACION = fileURLToPath(new URL('../../../prisma/migrations/20261221000000_dim_ceetps_jefatura_base/migration.sql', import.meta.url))
class Ensayo extends Error { constructor(public datos: any) { super('ensayo: rollback') } }
const hostArg = process.argv.find((a) => a.startsWith('--host='))?.slice('--host='.length) ?? ''
const prisma = new PrismaClient()
const DIR = fileURLToPath(new URL('../../../.agents/backups/', import.meta.url))
const FECHA = new Date().toISOString().slice(0, 10)
/** Respaldos y salidas del --apply llevan hora para no pisarse dentro del mismo día. */
const STAMP = new Date().toISOString().slice(0, 19).replace(/:/g, '')
const TANDA = 3000
const FILE_16 = '2026-12-03_fix_codigos_conflictos_para_revisar.csv'

type Tx = Prisma.TransactionClient
const num = (v: unknown) => Number(v)
const ymd = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? null : String(v))

// ───────────────────────────── carga ─────────────────────────────
interface Extras {
  puestos: Map<string, { literal: string | null; efector: string | null; registro: string | null; revista: string | null; hasta: string | null; baja: string | null; jcat: string | null }>
  personas: Map<string, string>
}
async function cargar(tx: Tx, conVinculos = false): Promise<{ e: Estado; x: Extras }> {
  const q = <T = any>(sql: string) => tx.$queryRawUnsafe<T[]>(sql)
  const [acts, cargos, concs, mapeo, rep, etq, inc, tra, pue, per, esp] = await Promise.all([
    q('select id, id_sial_rol, cuil, codigo_cargo, fecha_desde, fecha_hasta from dim_actividad_hechos'),
    q('select * from dim_cargos'),
    q(`select c.id::text id, c.tipo::text tipo, c.estado::text estado, c.codigo_cargo, c.id_sial_rol_baja,
         exists (select 1 from dim_concurso_ceetps e where e.concurso_id = c.id) ceetps,
         c.efector, c.codigo_registro, c.tipo_cargo_id, c.especialidad_id, c.motivo_origen motivo from dim_concurso c`),
    q(`select id_sial_rol, array_agg(distinct codigo_cargo order by codigo_cargo) cods from dim_mapeo_cargo
         where fuente = 'nominal' and id_sial_rol is not null group by 1`),
    q('select codigo_cargo, codigo_reparticion from dim_cargos_reparticion'),
    q('select codigo_cargo, count(*) n from dim_etiquetas_cargo group by 1'),
    q('select codigo_cargo, count(*) n from dim_incidencias where codigo_cargo is not null group by 1'),
    q('select codigo_cargo, count(*) n from dim_transferencias_declaradas where codigo_cargo is not null group by 1'),
    q('select id_sial_rol, literal_puesto, efector, codigo_registro, situacion_revista, puesto_hasta, bajas_exist, especialidad, jcat from dim_puestos'),
    q('select cuil, apellido_nombre from dim_personas'),
    q('select e.id, e.nombre, e.tipo_cargo_id, t.codigo_registro from dim_especialidades e join dim_tipos_cargos t on t.id = e.tipo_cargo_id'),
  ])
  const cont = (r: any[]) => new Map<string, number>(r.map((f) => [f.codigo_cargo as string, num(f.n)]))
  const e: Estado = {
    actividades: acts.map((a) => ({ id: a.id, idSialRol: a.id_sial_rol, cuil: a.cuil, codigo: a.codigo_cargo || null, desde: ymd(a.fecha_desde), hasta: ymd(a.fecha_hasta) })),
    cargos: cargos as CargoRow[],
    concursos: concs.map((c) => ({ id: c.id, tipo: c.tipo, estado: c.estado, codigo: c.codigo_cargo || null, idSialRolBaja: c.id_sial_rol_baja, motivo: c.motivo, ceetps: c.ceetps, efector: c.efector, registro: c.codigo_registro, tipoCargoId: c.tipo_cargo_id, especialidadId: c.especialidad_id })),
    mapeo: new Map(mapeo.map((m) => [m.id_sial_rol as string, m.cods as string[]])),
    reparticion: new Map(rep.map((r) => [r.codigo_cargo as string, r.codigo_reparticion as string])),
    puestos: new Map(pue.map((p) => [p.id_sial_rol as string, { efector: p.efector as string | null, registro: p.codigo_registro as string | null, especialidad: p.especialidad as string | null }])),
    especialidades: new Map(esp.map((r) => [num(r.id), { nombre: r.nombre as string, tipoCargoId: num(r.tipo_cargo_id), registro: r.codigo_registro as string }])),
    etiquetasPorCargo: cont(etq), incidenciasPorCodigo: cont(inc), transferenciasPorCodigo: cont(tra),
  }
  const x: Extras = {
    puestos: new Map(pue.map((p) => [p.id_sial_rol, { literal: p.literal_puesto, efector: p.efector, registro: p.codigo_registro, revista: p.situacion_revista, hasta: ymd(p.puesto_hasta), baja: ymd(p.bajas_exist), jcat: (p.jcat as string | null) || null }])),
    personas: new Map(per.map((p) => [p.cuil, p.apellido_nombre])),
  }
  if (conVinculos) {
    const v = await q('select codigo_jefatura, codigo_base, id_sial_rol from dim_ceetps_jefatura_base')
    e.vinculos = new Map(v.map((r) => [r.codigo_jefatura as string, { base: r.codigo_base as string, idSialRol: r.id_sial_rol as string }]))
  }
  return { e, x }
}

// ───────────────────────────── salidas ─────────────────────────────
function csv(filas: Record<string, unknown>[], cols: string[]): string {
  const f = (v: unknown) => {
    const s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [cols.join(','), ...filas.map((r) => cols.map((c) => f(r[c])).join(','))].join('\n') + '\n'
}
function escribir(nombre: string, contenido: string): string {
  mkdirSync(DIR, { recursive: true })
  const p = DIR + nombre
  writeFileSync(p, contenido, 'utf8')
  console.log('  escrito', p)
  return p
}
function tabla(cols: string[], filas: (string | number)[][]): string {
  return ['| ' + cols.join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|', ...filas.map((f) => '| ' + f.join(' | ') + ' |')].join('\n')
}
const n = (v: number) => v.toLocaleString('es-AR')

interface FilaM4 { [k: string]: unknown; vigente: boolean }
/** Actividades abiertas cuyo código no cruza con dim_cargos en el estado dado. */
function calcularM4(e: Estado, x: Extras, p: Plan): FilaM4[] {
  const cargos = new Set(e.cargos.map((c) => c.codigo_cargo))
  const itemPorId = new Map(p.items.map((i) => [i.a.id, i]))
  return e.actividades.filter((a) => esAbierta(a) && !(a.codigo && cargos.has(a.codigo))).map((a) => {
    const pu = x.puestos.get(a.idSialRol)
    const m = e.mapeo.get(a.idSialRol)
    const it = itemPorId.get(a.id)
    const clase = !a.codigo ? 'nula' : /^\d+$/.test(a.codigo) ? 'codigo de carrera' : 'codigo inexistente'
    const resultado = !m ? 'sin mapeo: no se puede asignar cargo'
      : m.length > 1 ? `mapeo con dos codigos (${m.join(' | ')}) sin regla aplicable`
      : !cargos.has(m[0]!) ? `el mapeo da ${m[0]} pero ese cargo no existe en dim_cargos (no se inventa)`
      : `el mapeo da ${m[0]} pero la renumeracion lo bloqueo: ${it?.motivo ?? ''}`
    const vigente = !!pu && pu.hasta === null && pu.baja === null
    return {
      id_sial_rol: a.idSialRol, cuil: a.cuil, apellido_nombre: a.cuil ? x.personas.get(a.cuil) ?? '' : '', efector: pu?.efector ?? '',
      carrera: pu?.registro ?? '', puesto: pu?.literal ?? '', situacion_revista: pu?.revista ?? '', codigo_actual: a.codigo ?? '',
      clase, codigo_mapeo: m ? m.join(' | ') : '', resultado, actividad_desde: a.desde ?? '', puesto_hasta: pu?.hasta ?? '', baja_en_padron: pu?.baja ?? '',
      vigente,
    }
  })
}
const COLS_M4 = ['id_sial_rol', 'cuil', 'apellido_nombre', 'efector', 'carrera', 'puesto', 'situacion_revista', 'codigo_actual', 'clase', 'codigo_mapeo', 'resultado', 'actividad_desde', 'puesto_hasta', 'baja_en_padron']
function excelM4(nombre: string, filas: FilaM4[], leyenda: string) {
  const wb = XLSX.utils.book_new()
  const hoja = (fs: FilaM4[]) => XLSX.utils.json_to_sheet(fs.map((f) => Object.fromEntries(COLS_M4.map((c) => [c, f[c]]))), { header: COLS_M4 })
  const vig = filas.filter((f) => f.vigente)
  const nov = filas.filter((f) => !f.vigente)
  const porResultado = (fs: FilaM4[]) => [...fs.reduce((m, f) => m.set(String(f.clase), (m.get(String(f.clase)) ?? 0) + 1), new Map<string, number>())]
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['M4: actividades abiertas que no cruzan con dim_cargos'], [leyenda], [],
    ['Vigente = dim_puestos existe, sin puesto_hasta y sin baja en el padrón.'], [],
    ['hoja', 'filas'], ['vigentes', vig.length], ['no vigentes', nov.length], [],
    ['clase (vigentes)', 'filas'], ...porResultado(vig), [], ['clase (no vigentes)', 'filas'], ...porResultado(nov),
  ]), 'resumen')
  XLSX.utils.book_append_sheet(wb, hoja(vig), 'vigentes')
  XLSX.utils.book_append_sheet(wb, hoja(nov), 'no vigentes')
  mkdirSync(DIR, { recursive: true })
  XLSX.writeFile(wb, DIR + nombre)
  console.log('  escrito', DIR + nombre)
}

function leer16(): Record<string, string>[] {
  const f = DIR + FILE_16
  if (!existsSync(f)) return []
  const wb = XLSX.read(readFileSync(f, 'utf8'), { type: 'string' })
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]!], { defval: '' })
}
const cambios = (c: { antes: CargoRow; despues: CargoRow; columnas: string[] }) =>
  c.columnas.map((k) => `${k}: ${ymd(c.antes[k]) ?? ''} -> ${ymd(c.despues[k]) ?? ''}`).join(' ; ')

// ───────────────────────────── dry-run ─────────────────────────────
function informe(e: Estado, x: Extras, p: Plan, ctrl: Control[], m4Antes: FilaM4[], m4Despues: FilaM4[]): string {
  const L: string[] = []
  const items = p.items
  const dif = items.filter((i) => i.mapeo && i.decision !== 'igual')
  const abiertasDif = dif.filter((i) => esAbierta(i.a))
  L.push(`# Renumeración MSGC: informe DRY-RUN (${FECHA})`, '', 'Solo lectura: no se escribió nada en la base. Mapeo: dim_mapeo_cargo, fuente nominal.', '')
  L.push('## 1. Conteos por tipo de diferencia (actividades, abiertas y cerradas)', '')
  const tipos = [TIPOS.numero, TIPOS.carrera, TIPOS.sinCodigo, TIPOS.prefijo, TIPOS.distinto]
  L.push(tabla(['tipo de diferencia', 'total', 'abiertas', 'renumera', 'excluida', 'bloqueada'], tipos.map((t) => {
    const f = dif.filter((i) => i.tipo === t)
    return [t, n(f.length), n(f.filter((i) => esAbierta(i.a)).length), ...(['renumera', 'excluida', 'bloqueada'] as const).map((d) => n(f.filter((i) => i.decision === d).length))]
  })), '')
  L.push(`Actividades: ${n(e.actividades.length)}. Con mapeo y diferencia: ${n(dif.length)} (abiertas ${n(abiertasDif.length)}). A renumerar: ${n(p.moves.size)}. Sin mapeo: ${n(items.filter((i) => i.decision === 'sin mapeo').length)}.`, '')
  const pares = new Map<string, number>()
  for (const i of dif.filter((i) => i.tipo === TIPOS.distinto && i.a.codigo)) {
    const k = `${i.a.codigo!.replace(/-\d+$/, '')} -> ${i.mapeo!.split(' | ')[0]!.replace(/-\d+$/, '')}`
    pares.set(k, (pares.get(k) ?? 0) + 1)
  }
  L.push('Prefijos del tipo "distinto" (manda el prefijo del mapeo, M2):', '', tabla(['prefijo sistema -> mapeo', 'actividades'], [...pares].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, n(v)])), '')

  L.push('## 2. Conflictos y exclusiones', '')
  const motivos = new Map<string, number>()
  for (const i of items.filter((i) => i.decision === 'excluida' || i.decision === 'bloqueada')) {
    const k = `${i.decision}: ${i.motivo.startsWith('el cargo ') ? 'el cargo destino sigue ocupado por ' + (i.motivo.match(/\[(.*)\]$/)?.[1] ?? '') : i.motivo}`
    motivos.set(k, (motivos.get(k) ?? 0) + 1)
  }
  L.push(tabla(['decisión y motivo', 'actividades'], [...motivos].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, n(v)])), '', 'Detalle completo en el CSV de actividades. Los bloqueados quedan con su código actual hasta que se resuelva quién ocupa el cargo destino.', '')
  const c16 = leer16()
  if (c16.length) {
    L.push(`### Los ${c16.length} conflictos conocidos (${FILE_16})`, '')
    L.push(tabla(['id_sial_rol', 'cod. mapeo', 'cod. sistema', 'abierta', 'decisión del plan'], c16.map((r) => {
      const it = items.filter((i) => i.a.idSialRol === r.id_sial_rol)
      const ab = it.find((i) => esAbierta(i.a)) ?? it[0]
      return [r.id_sial_rol, r.cod_mapeo, r.cod_sistema, ab ? (esAbierta(ab.a) ? 'sí' : 'no') : '-', ab ? `${ab.decision}${ab.motivo ? ': ' + ab.motivo : ''}` : 'sin actividad']
    })), '')
  }
  L.push(`Cargos con dos ocupantes abiertos tras el plan: ${p.duplicadosAbiertosResiduales.size} (el --apply se detiene si es > 0).`, '')
  if (p.duplicadosAbiertosResiduales.size)
    L.push(`Detalle: ` +
      [...p.duplicadosAbiertosResiduales.keys()].slice(0, 20).join(', '), '')

  L.push('## 3. Doble cargo (id_sial_rol con dos códigos en el mapeo)', '')
  const dob = p.dobles
  const fam = (f: string) => dob.filter((d) => d.familia === f)
  L.push(tabla(['familia', 'id_sial_rol', 'con problema'], (['CEETPS', 'CPH', 'no encaja'] as const).map((f) => [f, n(fam(f).length), n(fam(f).filter((d) => d.problema).length)])), '')
  L.push('Regla CEETPS: la actividad abierta lleva el código de jefatura (-J-) y el cargo base queda Vigente + Ocupado, sin segunda actividad (el índice único de una actividad abierta por id_sial_rol no se toca).',
    'Regla CPH: una persona tiene un solo cargo vigente y el otro queda retenido con la cadena existente (cargo_retenido_codigo / cargo_base_codigo).', '')
  const ce = fam('CEETPS').filter((d) => d.jefe)
  const estadoAct = (d: (typeof ce)[number]) => (d.codigoActual === d.jefe ? 'ya en jefatura' : d.codigoActual === d.base ? 'en base (pasa a jefatura)' : 'en otro código (pasa a jefatura)')
  const porEst = new Map<string, number>()
  for (const d of ce) porEst.set(estadoAct(d), (porEst.get(estadoAct(d)) ?? 0) + 1)
  L.push('CEETPS, ubicación de la actividad:', '', tabla(['situación', 'id_sial_rol'], [...porEst].map(([k, v]) => [k, n(v)])), '')
  const forz = p.cargos.filter((c) => p.codigosDobles.has(c.codigo))
  L.push(`Cargos de doble cargo CEETPS (jefatura + base) a dejar Vigente + Ocupado: ${n(p.codigosDobles.size)}; filas que cambian: ${n(forz.length)} (` +
    `sub_estado ${n(forz.filter((c) => c.columnas.includes('sub_estado')).length)}, estado ${n(forz.filter((c) => c.columnas.includes('estado')).length)}).`, '')
  L.push(`**Vínculo jefatura <-> base (decisión de Jorge):** tabla nueva \`dim_ceetps_jefatura_base\` (codigo_jefatura PK, codigo_base único, id_sial_rol, timestamps), migración \`20261221000000_dim_ceetps_jefatura_base\` escrita y SIN aplicar. El --apply llena ${n(p.vinculosCeetps.length)} vínculos (upsert, idempotente); la actividad abierta lleva la jefatura y el cargo base queda Vigente + Ocupado. No se escribe cargo_base_codigo para esto. Antes del --apply real hay que aplicar la migración (el --ensayo la corre dentro de su transacción y la revierte).`, '',
    'Procesos que derivan sub_estado de dim_cargos y deben respetar el vínculo (si no, el base vuelve a Vacante): `carga-semanal/procesadores/cargos-salud.ts`, `carga-semanal/procesadores/bajas-salud.ts`, `dim-incidencias/dim-incidencias.service.ts`, `retenciones/retenciones.service.ts`, `transferencias/transferencias.service.ts`, `solicitudes-alta/operaciones-cargo.ts`, `shared/dimCargoEstados.ts`, `autorizaciones/autorizaciones.service.ts`, y los scripts `normalizar_estados_dim_cargos.sql` y `scripts/sql/recalcular-sub-estado-cargos.sql`. No se modificaron en esta pasada.', '')
  const eg = dob.filter((d) => d.eg)
  const sg = dob.filter((d) => d.sgaii)
  L.push(`**Escalafón general (EG), decisión de Jorge:** EG no se gestiona (se designa, no se concursa). EG-J es solo la jefatura y no tiene cargo base: de los ${n(dob.length)} id_sial_rol con dos códigos, ${n(eg.length)} son EG. La actividad lleva el EG-J; el EG- base del mapeo se ignora (no se vincula, no se marca Ocupado, no entra a dim_ceetps_jefatura_base) y no hace falta que exista en dim_cargos. Con la jefatura inexistente en dim_cargos la actividad queda excluida: ${n(eg.filter((d) => d.problema).length)}. Ningún concurso automático para EG ni EG-J.`, '')
  L.push(`**SGAII-J (confirmado por Jorge):** funciona como enfermería/CEETPS: ${n(sg.length)} id_sial_rol con jefatura SGAII-J + base SGAII-; se concursa solo el base, la jefatura se designa. Se tratan igual que ENF/TEC (vínculo jefatura/base, base Vigente + Ocupado). Con problema: ${n(sg.filter((d) => d.problema).length)}. Listados aparte en \`_dobles_sgaii.csv\`.`, '')
  const conJcat = (ds: typeof dob) => ds.filter((d) => x.puestos.get(d.idSialRol)?.jcat).length
  const ce2 = dob.filter((d) => d.familia === 'CEETPS' && !d.eg && !d.sgaii)
  L.push('**Jefatura designada = JCAT (regla de Jorge):** una jefatura está designada cuando el puesto tiene valor en JCAT del archivo semanal de cargos salud. dim_puestos.jcat ya guarda ese campo; este script no decide con JCAT (el doble código del mapeo manda). Para revisar: id_sial_rol con doble código cuyo puesto tiene JCAT (de ' + n(ce2.length) + ' CEETPS: ' + n(conJcat(ce2)) + '; de ' + n(sg.length) + ' SGAII-J: ' + n(conJcat(sg)) + '; de ' + n(eg.length) + ' EG-J: ' + n(conJcat(eg)) + '). Pendiente para los procesadores de carga: usar JCAT para decidir si un puesto ocupa jefatura.', '')
  const casos = dob.filter((d) => d.problema || d.familia !== 'CEETPS')
  L.push(`### Casos fuera de la renumeración, para Jorge: ${n(casos.length)}`, '', 'Quedan sin tocar (sin vínculo, sin forzar Vigente/Ocupado).', '')
  if (casos.length) L.push(tabla(['id_sial_rol', 'familia', 'códigos', 'actual', 'problema'], casos.slice(0, 30).map((d) => [d.idSialRol, d.familia, d.codigos.join(' / '), d.codigoActual ?? '', d.problema])), '', 'Resto en el CSV de dobles.', '')

  L.push('## 4. Efectos en dim_cargos', '')
  const porCol = COLS_CARGO.map((c) => [c, n(p.cargos.filter((x) => x.columnas.includes(c)).length)] as [string, string]).filter(([, v]) => v !== '0')
  L.push(`Cargos que cambian: ${n(p.cargos.length)} (tocados por ocupación: ${n(p.codigosTocados.size)}).`, '', tabla(['columna', 'filas que cambian'], porCol), '')
  const sub = new Map<string, number>()
  for (const c of p.cargos.filter((c) => c.columnas.includes('sub_estado'))) {
    const k = `${c.antes.sub_estado} -> ${c.despues.sub_estado}`
    sub.set(k, (sub.get(k) ?? 0) + 1)
  }
  L.push(tabla(['sub_estado', 'cargos'], [...sub].map(([k, v]) => [k, n(v)])), '')
  const md = p.medicion
  L.push('Qué sigue al ocupante cuando pasa del cargo X (código viejo) al cargo N (código del mapeo):', '', tabla(['concepto', 'cargos'], [
    ['cargos N que reciben un ocupante (sin doble cargo)', n(md.entran)],
    ['  con fila X en dim_cargos', n(md.conOrigen)],
    ['  retención de N ya igual a la de X (sin cambio)', n(md.retencionIgual)],
    ['  retención de X copiada a N (periodo_hasta incluido)', n(md.retencionMovida)],
    ['  sin fila X (código de carrera, nulo o inexistente): se limpia lo que N tenía de su ocupante anterior', n(md.retencionSinOrigen)],
    ['    de esos, N tenía retención no vacía (se limpia)', n(md.retencionSinOrigenNoVacia)],
    ['    de esos, retención que no viajó a otro cargo (se pierde por la limpieza; queda en el respaldo)', n(md.retencionSinOrigenNoViajo)],
    ['efector de N alineado con dim_puestos del ocupante', n(md.efectorCopiado)],
    ['codigo_registro de N alineado con dim_puestos del ocupante', n(md.registroCopiado)],
    [`especialidad de N distinta de la del puesto del ocupante (de ${n(md.especialidadPuestoComparadas)} con especialidad en el puesto)`, n(md.especialidadDifierePuesto)],
    ['  alineada: especialidad_id de N = especialidad del puesto', n(md.especialidadAlineada)],
    ['  alineada, y además cambia tipo_cargo_id', n(md.tipoAlineado)],
    ['  sin resolver (nombre ausente o ambiguo en dim_especialidades): el cargo no cambia, listado abajo y en el CSV', n(md.especialidadSinResolver.length)],
    ['(referencia) tipo_cargo_id de N distinto del de X, ambos con valor', n(md.tipoCargoDifiereDeX)],
    ['(referencia) especialidad_id de N distinta de la de X, ambas con valor', n(md.especialidadDifiereDeX)],
    ['repartición de X copiada a N', n(md.reparticionMovida)],
    ['repartición limpiada (N sin origen, X sin repartición, o cargo que queda vacío)', n(md.reparticionLimpiada)],
    ['cargos que quedan vacíos con retención que nadie recibe (el --apply se detiene si > 0)', n(md.retencionPerdida.length)],
  ]), '')
  const porEsp = p.cargos.filter((c) => c.columnas.includes('especialidad_id') || c.columnas.includes('tipo_cargo_id'))
  L.push(`Cargos cuyo tipo o especialidad cambia por alinearse con el puesto del ocupante: ${n(porEsp.length)}. Lista completa en el CSV de atributos.`, '')
  if (porEsp.length) L.push(tabla(['cargo', 'cambios'], porEsp.slice(0, 30).map((c) => [c.codigo, c.columnas.filter((k) => k === 'especialidad_id' || k === 'tipo_cargo_id').map((k) => `${k}: ${c.antes[k] ?? ''} -> ${c.despues[k] ?? ''}`).join(' ; ')])), '')
  if (md.especialidadSinResolver.length) L.push('Especialidades del puesto que no se pudieron resolver (el cargo queda como está):', '', tabla(['cargo', 'ocupante', 'especialidad del cargo', 'especialidad del puesto', 'motivo'], md.especialidadSinResolver.slice(0, 30).map((s) => [s.codigo, s.idSialRol, s.cargo, s.puesto, s.motivo])), '')
  if (md.retencionPerdida.length) L.push('Retención sin receptor: ' + md.retencionPerdida.slice(0, 30).join(', '), '')
  L.push(`Cargos cuyo efector o carrera de dim_puestos del nuevo ocupante difería del cargo (se alinean con el puesto): ${n(p.incoherentes.length)}`, '')
  if (p.incoherentes.length) L.push(tabla(['cargo', 'ocupante', 'cargo (efector / carrera)', 'puesto (efector / carrera)'], p.incoherentes.slice(0, 30).map((c) => [c.codigo, c.idSialRol, c.cargo, c.puesto])), '')

  L.push('## 5. Concursos (dim_concurso.codigo_cargo)', '')
  const rg = (r: string) => p.concursos.filter((c) => c.regla === r).length
  L.push(tabla(['concepto', 'cantidad'], [
    ['concursos cuyo código cambia', n(p.concursos.length)], ['  por la baja (id_sial_rol_baja con código único del mapeo)', n(rg('baja'))],
    ['  por el código viejo (destino único)', n(rg('codigo'))],
    ['  de esos, con efector/carrera/tipo/especialidad distintos de los del cargo destino (se alinean)', n(p.concursos.filter((c) => c.atributosCambian).length)],
    ['propuestas descartadas (dejarían dos concursos abiertos en el mismo cargo)', n(p.concursosDescartados.length)],
    ['CEETPS ENF duplicados conocidos, sin tocar (cargos / concursos)', `${p.codigosCongelados.size} / ${p.concursosCongelados.size}`],
  ]), '')
  L.push(`Concursos por retención de cargo (motivo retencion_de_cargo): ${n(p.concursosRetencion)}. Siguen al cargo R- reemplazante por su propio código y nunca se mueven por la baja del titular (decisión de Jorge).`, '')
  L.push(`Concursos con baja cuya actividad quedó bloqueada/excluida (no se mueven, se listan): ${n(p.concursosBajaSinMover.length)}. La regla por baja solo vale si todas las actividades de ese id_sial_rol quedaron renumera/igual.`, '')
  if (p.concursosBajaSinMover.length) L.push(tabla(['concurso_id', 'código actual', 'propuesto por el mapeo', 'id_sial_rol baja', 'decisión de la actividad'], p.concursosBajaSinMover.slice(0, 30).map((c) => [c.id, c.codigo, c.propuesto, c.idSialRolBaja, c.decision])), '')
  const jef = p.concursosEnJefatura
  L.push('### Jefaturas CEETPS/EG: no se concursan', '', 'La renumeración no mueve ni crea concursos hacia jefaturas no CPH (-J- sin prefijo CPH): ' + n(p.concursosDescartados.filter((c) => c.motivo.includes('jefatura')).length) + ' propuestas descartadas por esto.', '')
  L.push(`Concursos abiertos hoy sobre jefaturas no CPH (se informan, no se tocan): ${n(jef.length)}`, '')
  if (jef.length) L.push(tabla(['concurso_id', 'cargo', 'tipo', 'estado'], jef.map((c) => [c.id, c.codigo ?? '', c.tipo, c.estado])), '')
  L.push('Caminos automáticos que crean concursos sin excluir jefaturas (fuera del alcance de este script; queda para el workflow siguiente):', '',
    '- `dim-incidencias.service.ts` `crearDimConcursosParaCargosTx` (altas aprobadas; `operaciones-cargo.ts` lo usa): filtra solo por concurso abierto existente, no por jefatura.',
    '- `dim-concurso.helpers.ts` `crearConcursoDimTx` (único camino de creación desde incidencias de baja, también las que genera bajas-salud): sin filtro de jefatura.',
    '- `actualizadores.service.ts` (Actualizador de concursos, `dimConcurso.createMany`): crea según el archivo, sin filtro de jefatura.', '')
  L.push('Regla: el concurso sigue al cargo. Un concurso abierto = estado distinto de finalizado. dim_concurso.codigo_cargo_mapeo no se modifica.', '')

  L.push('## 6. Retenciones, repartición, incidencias y otras referencias', '')
  const conRef = e.cargos.filter((c) => c.cargo_retenido_codigo || c.cargo_base_codigo).length
  L.push(tabla(['referencia', 'filas existentes', 'filas que cambian'], [
    ['dim_cargos.cargo_retenido_codigo / cargo_base_codigo', n(conRef), n(p.cargos.filter((c) => c.columnas.some((k) => k === 'cargo_retenido_codigo' || k === 'cargo_base_codigo')).length)],
    ['dim_cargos_reparticion (la de X se copia a N si difiere; se limpia la huérfana)', n(e.reparticion.size), `${n(p.reparticion.filter((r) => r.reparticion).length)} copiadas / ${n(p.reparticion.filter((r) => !r.reparticion).length)} eliminadas`],
    ['dim_incidencias.codigo_cargo', n([...e.incidenciasPorCodigo.values()].reduce((a, b) => a + b, 0)), n(p.incidencias.reduce((a, b) => a + b.n, 0))],
    ['dim_transferencias_declaradas.codigo_cargo', n([...e.transferenciasPorCodigo.values()].reduce((a, b) => a + b, 0)), n(p.transferencias.reduce((a, b) => a + b.n, 0))],
    ['dim_etiquetas_cargo (en cargos tocados)', n([...e.etiquetasPorCargo.values()].reduce((a, b) => a + b, 0)), `${n(p.etiquetasAfectadas)} (el --apply se detiene si es > 0)`],
  ]), '')

  const rs = p.refsSinDestino
  L.push('### Referencias de códigos que se mueven pero no tienen destino único (no se remapean)', '',
    `Códigos viejos afectados: ${n(rs.length)}; incidencias: ${n(rs.reduce((a, b) => a + b.incidencias, 0))}; transferencias: ${n(rs.reduce((a, b) => a + b.transferencias, 0))}; concursos sin propuesta: ${n(rs.reduce((a, b) => a + b.concursos, 0))}. Lista completa en el CSV de referencias sin destino.`, '')
  if (rs.length) L.push(tabla(['código viejo', 'destinos posibles', 'incidencias', 'transferencias', 'concursos'], rs.slice(0, 30).map((r) => [r.viejo, r.destinos.join(' / '), n(r.incidencias), n(r.transferencias), n(r.concursos)])), '')

  const dobleCph = p.dobles.filter((d) => d.familia === 'CPH').length
  const diaPou = p.cargos.filter((c) => c.despues.modalidad === 'POF' && c.despues.dia_pou != null).length
  L.push('### Cifras de impacto (se informan; con 0 solo se documentan)', '', tabla(['concepto', 'cantidad'], [
    ['actividades excluidas (sin mapeo en dim_cargos, doble no encaja)', n(p.items.filter((i) => i.decision === 'excluida').length)],
    ['actividades bloqueadas (el cargo destino sigue ocupado)', n(p.items.filter((i) => i.decision === 'bloqueada').length)],
    ['dobles CPH (sin renumerar, falta definir el vigente)', n(dobleCph)],
    ['dobles CEETPS con problema (fuera, para Jorge)', n(p.dobles.filter((d) => d.familia === 'CEETPS' && d.problema).length)],
    ['dobles EG (el base se ignora)', n(p.dobles.filter((d) => d.eg).length)],
    ['dobles SGAII-J (como CEETPS, confirmado por Jorge)', n(p.dobles.filter((d) => d.sgaii).length)],
    ['retención de N sin origen que no viajó a otro cargo (frena el apply si > 0)', n(p.medicion.retencionSinOrigenNoViajo)],
    ['cargos vacíos con retención sin receptor (frena el apply si > 0)', n(p.medicion.retencionPerdida.length)],
    ['incidencias que cambian de código', n(p.incidencias.reduce((a, b) => a + b.n, 0))],
    ['transferencias que cambian de código', n(p.transferencias.reduce((a, b) => a + b.n, 0))],
    ['repartición que cambia (copiadas / eliminadas)', `${n(p.reparticion.filter((r) => r.reparticion).length)} / ${n(p.reparticion.filter((r) => !r.reparticion).length)}`],
    ['etiquetas en cargos tocados (frena el apply si > 0)', n(p.etiquetasAfectadas)],
    ['cargos que pasan a POF conservando dia_pou', n(diaPou)],
  ]), '')
  L.push('## 7. Actividades abiertas que no cruzan con dim_cargos (M4)', '')
  const clase = (f: FilaM4[]) => ['nula', 'codigo de carrera', 'codigo inexistente'].map((c) => n(f.filter((r) => r.clase === c).length))
  L.push(`Hoy: ${n(m4Antes.length)}. Después de renumerar: ${n(m4Despues.length)} (se resuelven ${n(m4Antes.length - m4Despues.length)}).`, '')
  L.push(tabla(['', 'total', 'nulas', 'código de carrera', 'código inexistente'], [
    ['hoy', n(m4Antes.length), ...clase(m4Antes)],
    ['quedan (vigentes)', n(m4Despues.filter((r) => r.vigente).length), ...clase(m4Despues.filter((r) => r.vigente))],
    ['quedan (no vigentes)', n(m4Despues.filter((r) => !r.vigente).length), ...clase(m4Despues.filter((r) => !r.vigente))],
  ]), '')
  const res = new Map<string, number>()
  for (const r of m4Despues) { const k = String(r.resultado).replace(/\b[A-Z][A-Za-z-]*-\d+\b/g, 'COD').replace(/ \| /g, ' / ').replace(/: .*$/, ''); res.set(k, (res.get(k) ?? 0) + 1) }
  L.push(tabla(['qué pasa con las que quedan', 'actividades'], [...res].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, n(v)])), '', 'Excel con hojas vigentes / no vigentes: ver archivos generados.', '')

  L.push('## 8. Controles proyectados (estado resultante del plan)', '', tabla(['control', 'resultado', 'detalle'], ctrl.map((c) => [c.nombre, c.ok ? 'OK' : 'FALLA', c.detalle])), '')
  L.push('## 9. X-6 (Árbol: nodos manuales)', '',
    'Verificado leyendo `procesadores/arbol.ts` y `organigrama.service.ts`: el reemplazo conserva los manuales ausentes del archivo y reinserta con `createMany` sin `origen`, por lo que toma el default `arbol` de la columna. El nodo manual que el Árbol trae pasa entonces a origen `arbol`. Sin pendiente por este lado. Falta solamente aplicar la migración `20261220000000_dim_organigrama_origen` y su backfill antes de la primera carga.', '')
  return L.join('\n')
}

async function dryRun() {
  const t0 = Date.now()
  const { e, x } = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '120s'")
    return cargar(tx)
  }, { timeout: 300_000, maxWait: 60_000 })
  console.log(`  leído en ${Date.now() - t0} ms: ${e.actividades.length} actividades, ${e.cargos.length} cargos, ${e.concursos.length} concursos`)
  const p = calcularPlan(e)
  const post = aplicarEnMemoria(e, p)
  const ctrl = controlar(post, p)
  const m4Antes = calcularM4(e, x, calcularPlan({ ...e, actividades: [] }))
  const m4Despues = calcularM4(post, x, p)
  const base = `${FECHA}_renumeracion_msgc_dryrun`
  escribir(`${base}.md`, informe(e, x, p, ctrl, m4Antes, m4Despues))
  escribir(`${base}_actividades.csv`, csv(p.items.filter((i) => i.mapeo && i.decision !== 'igual').map((i) => ({
    id_sial_rol: i.a.idSialRol, cuil: i.a.cuil, abierta: esAbierta(i.a) ? 'si' : 'no', tipo_diferencia: i.tipo, codigo_actual: i.a.codigo, codigo_mapeo: i.mapeo,
    decision: i.decision, codigo_nuevo: i.nuevo, motivo: i.motivo,
  })), ['id_sial_rol', 'cuil', 'abierta', 'tipo_diferencia', 'codigo_actual', 'codigo_mapeo', 'decision', 'codigo_nuevo', 'motivo']))
  escribir(`${base}_cargos.csv`, csv(p.cargos.map((c) => ({ codigo_cargo: c.codigo, origen_atributos: c.origen, motivo: c.motivo, cambios: cambios(c) })), ['codigo_cargo', 'origen_atributos', 'motivo', 'cambios']))
  escribir(`${base}_concursos.csv`, csv([
    ...p.concursos.map((c) => ({ concurso_id: c.id, tipo: c.tipo, estado: c.estado, codigo_antes: c.antes, codigo_despues: c.despues, regla: c.regla, resultado: 'cambia' })),
    ...p.concursosDescartados.map((c) => ({ concurso_id: c.id, codigo_antes: c.codigo, codigo_despues: c.propuesto, regla: c.regla, resultado: 'descartado: ' + c.motivo })),
  ], ['concurso_id', 'tipo', 'estado', 'codigo_antes', 'codigo_despues', 'regla', 'resultado']))
  escribir(`${base}_atributos_puesto.csv`, csv(p.cargos.flatMap((c) => c.columnas.filter((k) => ['efector', 'codigo_registro', 'tipo_cargo_id', 'especialidad_id'].includes(k)).map((k) => ({
    codigo_cargo: c.codigo, motivo: c.motivo, columna: k, antes: c.antes[k], despues: c.despues[k],
  }))), ['codigo_cargo', 'motivo', 'columna', 'antes', 'despues']))
  escribir(`${base}_especialidad_sin_resolver.csv`, csv(p.medicion.especialidadSinResolver, ['codigo', 'idSialRol', 'cargo', 'puesto', 'motivo']))
  escribir(`${base}_referencias_sin_destino.csv`, csv(p.refsSinDestino.map((r) => ({ ...r, destinos: r.destinos.join(' | ') })), ['viejo', 'destinos', 'incidencias', 'transferencias', 'concursos']))
  escribir(`${base}_reparticion.csv`, csv(p.reparticion.map((r) => ({ codigo_cargo: r.codigo, antes: r.antes, despues: r.reparticion ?? '(se elimina)' })), ['codigo_cargo', 'antes', 'despues']))
  escribir(`${base}_dobles_sgaii.csv`, csv(p.dobles.filter((d) => d.sgaii).map((d) => ({ ...d, codigos: d.codigos.join(' | ') })), ['idSialRol', 'jefe', 'base', 'codigos', 'codigoActual', 'abierta', 'problema']))
  escribir(`${base}_dobles.csv`, csv(p.dobles.map((d) => ({ ...d, codigos: d.codigos.join(' | ') })), ['idSialRol', 'familia', 'eg', 'sgaii', 'jefe', 'base', 'codigos', 'codigoActual', 'abierta', 'propuesta', 'problema']))
  excelM4(`${FECHA}_M4_actividades_sin_cargo_proyeccion.xlsx`, m4Despues, 'PROYECCIÓN del dry-run: lo que quedaría sin cargo tras renumerar.')
  console.log('\nControles proyectados:')
  for (const c of ctrl) console.log(`  [${c.ok ? 'OK' : 'FALLA'}] ${c.nombre}: ${c.detalle}`)
  console.log('\nDRY-RUN: no se escribió nada en la base.')
}

// ───────────────────────────── apply ─────────────────────────────
const TIPO_SQL: Record<string, string> = {
  efector: 'text', tipo_cargo_id: 'int', especialidad_id: 'int', codigo_registro: 'text', literal_puesto: 'text', especialidad_cargo: 'text',
  jornada_enfermeria: 'text', dia_pou: 'text', tipo_origen: 'text', cargo_retenido_codigo: 'text', cargo_base_codigo: 'text',
  periodo_desde: 'date', periodo_hasta: 'date', periodo_renovado: 'boolean', fecha_renovacion: 'timestamptz', doc_renovacion: 'text',
  sub_estado: 'text', modalidad: 'text', estado: 'text',
}
const tandas = <T>(a: T[]) => Array.from({ length: Math.ceil(a.length / TANDA) }, (_, i) => a.slice(i * TANDA, (i + 1) * TANDA))

async function respaldar(tx: Tx, tabla: string, where: string, param: unknown[], nombreCsv: string): Promise<number> {
  if (ensayo) return (await tx.$queryRawUnsafe<unknown[]>(`select 1 from ${tabla} where ${where}`, ...param)).length
  const filas = await tx.$queryRawUnsafe<Record<string, unknown>[]>(`select * from ${tabla} where ${where}`, ...param)
  if (!filas.length) return 0
  escribir(`${STAMP}_renumeracion_msgc_antes_${nombreCsv}.csv`, csv(filas, Object.keys(filas[0]!)))
  return filas.length
}

async function aplicar() {
  const informeLineas: string[] = []
  const salida = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '300s'")
    // las lecturas siguen; una carga concurrente espera, así el plan no queda viejo
    const existe = (await tx.$queryRawUnsafe<{ t: string | null }[]>("select to_regclass('dim_ceetps_jefatura_base')::text t"))[0]?.t
    if (!existe) {
      if (!ensayo) throw new Error('Falta la tabla dim_ceetps_jefatura_base: aplicar antes la migración 20261221000000_dim_ceetps_jefatura_base (con OK de Jorge).')
      // ensayo: la migración se corre dentro de la transacción y se revierte con todo lo demás
      for (const sentencia of readFileSync(MIGRACION, 'utf8').replace(/^\s*--.*$/gm, '').split(';').map((t) => t.trim()).filter(Boolean)) await tx.$executeRawUnsafe(sentencia)
      informeLineas.push('Ensayo: dim_ceetps_jefatura_base creada dentro de la transacción (migración sin aplicar).')
    }
    await tx.$executeRawUnsafe('LOCK TABLE dim_actividad_hechos, dim_cargos, dim_concurso, dim_cargos_reparticion, dim_incidencias, dim_transferencias_declaradas, dim_ceetps_jefatura_base IN SHARE ROW EXCLUSIVE MODE')
    const { e, x } = await cargar(tx, true)
    const p = calcularPlan(e)
    if (p.duplicadosAbiertosResiduales.size > 0) throw new Error(`Quedarían ${p.duplicadosAbiertosResiduales.size} cargos con dos ocupantes abiertos (${[...p.duplicadosAbiertosResiduales.keys()].slice(0, 10).join(', ')}): resolver antes de aplicar.`)
    if (p.codigosCongelados.size !== config.ceetpsEnf) throw new Error(`Los CEETPS ENF con concursos duplicados deben ser ${config.ceetpsEnf} (--ceetps-enf=N si Negocio resolvió alguno) y son ${p.codigosCongelados.size}.`)
    if (p.medicion.retencionPerdida.length > 0) throw new Error(`Hay ${p.medicion.retencionPerdida.length} cargos que quedan vacíos con retención que nadie recibe (${p.medicion.retencionPerdida.slice(0, 10).join(', ')}): resolver antes de aplicar.`)
    const hayCambios = p.moves.size + p.cargos.length + p.concursos.length + p.reparticion.length + p.incidencias.length + p.transferencias.length + p.vinculosCeetps.filter((v) => e.vinculos?.get(v.jefe)?.base !== v.base || e.vinculos?.get(v.jefe)?.idSialRol !== v.idSialRol).length > 0
    console.log(`  plan: ${p.moves.size} actividades, ${p.cargos.length} cargos, ${p.concursos.length} concursos`)
    if (p.etiquetasAfectadas > 0) throw new Error(`Hay ${p.etiquetasAfectadas} etiquetas en cargos tocados: el script no las mueve. Definir el criterio antes de aplicar.`)
    if (hayCambios) {
      informeLineas.push('Respaldos (CSV de filas antes del cambio):')
      const resp = async (t: string, where: string, par: unknown[], nom: string) => informeLineas.push(`- ${t}: ${await respaldar(tx, t, where, par, nom)} filas`)
      await resp('dim_actividad_hechos', 'id in (select jsonb_array_elements_text($1::jsonb)::int)', [JSON.stringify([...p.moves.keys()])], 'dim_actividad_hechos')
      await resp('dim_cargos', 'codigo_cargo in (select jsonb_array_elements_text($1::jsonb))', [JSON.stringify(p.cargos.map((c) => c.codigo))], 'dim_cargos')
      await resp('dim_concurso', 'id in (select jsonb_array_elements_text($1::jsonb)::uuid)', [JSON.stringify(p.concursos.map((c) => c.id))], 'dim_concurso')
      await resp('dim_cargos_reparticion', 'codigo_cargo in (select jsonb_array_elements_text($1::jsonb))', [JSON.stringify(p.reparticion.map((r) => r.codigo))], 'dim_cargos_reparticion')
      await resp('dim_incidencias', 'codigo_cargo in (select jsonb_array_elements_text($1::jsonb))', [JSON.stringify(p.incidencias.map((r) => r.viejo))], 'dim_incidencias')
      await resp('dim_transferencias_declaradas', 'codigo_cargo in (select jsonb_array_elements_text($1::jsonb))', [JSON.stringify(p.transferencias.map((r) => r.viejo))], 'dim_transferencias_declaradas')

      let t = 0
      for (const lote of tandas([...p.moves].map(([id, nuevo]) => ({ id, nuevo })))) {
        t += await tx.$executeRawUnsafe('UPDATE dim_actividad_hechos a SET codigo_cargo = x.nuevo FROM jsonb_to_recordset($1::jsonb) AS x(id int, nuevo text) WHERE a.id = x.id', JSON.stringify(lote))
      }
      if (t !== p.moves.size) throw new Error(`dim_actividad_hechos: se esperaban ${p.moves.size} filas y se actualizaron ${t}`)
      informeLineas.push(`- actividades actualizadas: ${t}`)

      const defCols = ['codigo_cargo text', ...COLS_CARGO.map((c) => `${c} ${TIPO_SQL[c]}`)].join(', ')
      const sets = COLS_CARGO.map((c) => `${c} = x.${c}`).join(', ')
      let tc = 0
      for (const lote of tandas(p.cargos)) {
        const filas = lote.map((c) => ({ codigo_cargo: c.codigo, ...Object.fromEntries(COLS_CARGO.map((k) => [k, c.despues[k] ?? null])) }))
        tc += await tx.$executeRawUnsafe(`UPDATE dim_cargos c SET ${sets} FROM jsonb_to_recordset($1::jsonb) AS x(${defCols}) WHERE c.codigo_cargo = x.codigo_cargo`, JSON.stringify(filas))
      }
      if (tc !== p.cargos.length) throw new Error(`dim_cargos: se esperaban ${p.cargos.length} filas y se actualizaron ${tc}`)
      informeLineas.push(`- cargos actualizados: ${tc}`)

      for (const lote of tandas(p.reparticion.filter((r) => r.reparticion)))
        await tx.$executeRawUnsafe(`INSERT INTO dim_cargos_reparticion (codigo_cargo, codigo_reparticion) SELECT codigo, reparticion FROM jsonb_to_recordset($1::jsonb) AS x(codigo text, reparticion text)
          ON CONFLICT (codigo_cargo) DO UPDATE SET codigo_reparticion = EXCLUDED.codigo_reparticion, asignado_at = now()`, JSON.stringify(lote))
      const borrar = p.reparticion.filter((r) => !r.reparticion).map((r) => r.codigo)
      for (const lote of tandas(borrar)) await tx.$executeRawUnsafe('DELETE FROM dim_cargos_reparticion WHERE codigo_cargo in (select jsonb_array_elements_text($1::jsonb))', JSON.stringify(lote))
      let tk = 0
      for (const lote of tandas(p.concursos))
        tk += await tx.$executeRawUnsafe(`UPDATE dim_concurso c SET codigo_cargo = x.despues, efector = coalesce(x.efector, c.efector), codigo_registro = coalesce(x.registro, c.codigo_registro),
          tipo_cargo_id = coalesce(x.tipo_cargo_id, c.tipo_cargo_id), especialidad_id = coalesce(x.especialidad_id, c.especialidad_id), updated_at = now()
          FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, despues text, efector text, registro text, tipo_cargo_id int, especialidad_id int) WHERE c.id = x.id`,
          JSON.stringify(lote.map((c) => ({ id: c.id, despues: c.despues, efector: c.efector, registro: c.registro, tipo_cargo_id: c.tipoCargoId, especialidad_id: c.especialidadId }))))
      informeLineas.push(`- concursos actualizados: ${tk}; repartición: ${p.reparticion.length - borrar.length} copiadas, ${borrar.length} eliminadas`)
      informeLineas.push(`- retención de N sin origen limpiada: ${p.medicion.retencionSinOrigenNoVacia} (no viajó a otro cargo: ${p.medicion.retencionSinOrigenNoViajo})`)
      informeLineas.push(`- especialidad/tipo alineados con el puesto: ${p.medicion.especialidadAlineada} / ${p.medicion.tipoAlineado}; sin resolver: ${p.medicion.especialidadSinResolver.length}`)
      informeLineas.push(`- referencias sin destino único (no remapeadas): ${p.refsSinDestino.length} códigos viejos`)
      for (const lote of tandas(p.vinculosCeetps))
        await tx.$executeRawUnsafe(`INSERT INTO dim_ceetps_jefatura_base (codigo_jefatura, codigo_base, id_sial_rol) SELECT jefe, base, id_sial_rol FROM jsonb_to_recordset($1::jsonb) AS x(jefe text, base text, id_sial_rol text)
          ON CONFLICT (codigo_jefatura) DO UPDATE SET codigo_base = EXCLUDED.codigo_base, id_sial_rol = EXCLUDED.id_sial_rol, updated_at = now()`, JSON.stringify(lote.map((v) => ({ jefe: v.jefe, base: v.base, id_sial_rol: v.idSialRol }))))
      informeLineas.push(`- vínculos jefatura/base CEETPS en dim_ceetps_jefatura_base: ${p.vinculosCeetps.length}`)
      for (const [tabla, lista] of [['dim_incidencias', p.incidencias], ['dim_transferencias_declaradas', p.transferencias]] as const)
        if (lista.length) await tx.$executeRawUnsafe(`UPDATE ${tabla} t SET codigo_cargo = x.nuevo, updated_at = now() FROM jsonb_to_recordset($1::jsonb) AS x(viejo text, nuevo text) WHERE t.codigo_cargo = x.viejo`, JSON.stringify(lista))
    } else informeLineas.push('Sin cambios pendientes (ya estaba renumerado).')

    // controles sobre lo realmente escrito; si falla alguno se revierte todo
    const post = await cargar(tx, true)
    const ctrl = controlar(post.e, p)
    const replan = calcularPlan(post.e)
    ctrl.push({ nombre: 'idempotencia: un nuevo plan no tiene cambios', ok: replan.moves.size + replan.cargos.length + replan.concursos.length + replan.reparticion.length === 0, detalle: `${replan.moves.size} act., ${replan.cargos.length} cargos, ${replan.concursos.length} concursos, ${replan.reparticion.length} repartición` })
    for (const c of ctrl) console.log(`  [${c.ok ? 'OK' : 'FALLA'}] ${c.nombre}: ${c.detalle}`)
    if (ensayo) throw new Ensayo({ ctrl, post, replan, plan: p })
    if (ctrl.some((c) => !c.ok)) throw new Error('Controles fallidos: se revierte la transacción')
    return { ctrl, post, replan, plan: p }
  }, { timeout: 900_000, maxWait: 60_000 }).catch((err) => {
    if (!(err instanceof Ensayo)) throw err
    return err.datos as { ctrl: Control[]; post: { e: Estado; x: Extras }; replan: Plan; plan: Plan }
  })
  if (ensayo) {
    const m4e = calcularM4(salida.post.e, salida.post.x, salida.replan)
    const falla = salida.ctrl.some((c) => !c.ok)
    escribir(`${STAMP}_renumeracion_msgc_ensayo.md`, [
      `# Renumeración MSGC: ENSAYO del --apply (${STAMP})`, '',
      `Se ejecutó el apply completo (UPDATE por tandas, upserts, vínculos, controles posteriores) dentro de una transacción que terminó en ROLLBACK. **No quedó nada escrito.** Resultado: ${falla ? 'CON CONTROLES FALLIDOS' : 'todos los controles OK'}.`, '',
      ...informeLineas, '', '## Controles evaluados antes del rollback', '', tabla(['control', 'resultado', 'detalle'], salida.ctrl.map((c) => [c.nombre, c.ok ? 'OK' : 'FALLA', c.detalle])), '',
      `M4 tras el apply: ${m4e.length} actividades abiertas sin cargo (${m4e.filter((r) => r.vigente).length} vigentes, ${m4e.filter((r) => !r.vigente).length} no vigentes).`, '',
    ].join('\n'))
    console.log(`\nENSAYO terminado: ROLLBACK, la base no cambió. Controles: ${falla ? 'HAY FALLAS' : 'todos OK'}.`)
    if (falla) process.exitCode = 1
    return
  }

  const m4 = calcularM4(salida.post.e, salida.post.x, salida.replan)
  excelM4(`${STAMP}_M4_actividades_sin_cargo.xlsx`, m4, 'Estado real tras la renumeración.')
  escribir(`${STAMP}_renumeracion_msgc_apply.md`, [
    `# Renumeración MSGC: --apply (${STAMP})`, '', ...informeLineas, '', '## Controles', '',
    tabla(['control', 'resultado', 'detalle'], salida.ctrl.map((c) => [c.nombre, c.ok ? 'OK' : 'FALLA', c.detalle])), '',
    `M4: ${m4.length} actividades abiertas sin cargo (${m4.filter((r) => r.vigente).length} vigentes, ${m4.filter((r) => !r.vigente).length} no vigentes).`, '',
  ].join('\n'))
  console.log('\nAPPLY terminado.')
}

async function main() {
  const host = new URL(process.env.DATABASE_URL ?? 'postgresql://x@sin-url/').hostname
  console.log(`Renumeración MSGC (${apply ? 'APPLY' : 'dry-run'}) sobre ${host}`)
  if (apply && (hostArg.length < 8 || !host.includes(hostArg)))
    throw new Error(`--apply exige --host=<texto de 8+ caracteres contenido en el host de DATABASE_URL> (host actual: ${host}). No se escribió nada.`)
  if (apply) await aplicar()
  else await dryRun()
}
main().catch((err) => { console.error(err); process.exitCode = 1 }).finally(() => prisma.$disconnect())
