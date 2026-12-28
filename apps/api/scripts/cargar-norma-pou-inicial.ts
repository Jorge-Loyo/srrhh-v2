/**
 * Carga la norma POU vigente como versión 1: RESOL-2026-3286-GCABA-MSGC (GEDO RS-2026-35826907-GCABA-MSGC)
 * y su Anexo I IF-2026-35805870-GCABA-DGAYDRH. Fuente: el CSV del anexo en Doc/Referencias/POU, que coincide
 * con el PDF del IF (los 33 hospitales y sus totales).
 *
 * Uso:  npx tsx scripts/cargar-norma-pou-inicial.ts            (simulación, no escribe)
 *       npx tsx scripts/cargar-norma-pou-inicial.ts --aplicar  (escribe; falla si ya hay versiones)
 *
 * Diseño: Doc/Planificacion/Sprints/PLAN_MODIFICACION_NORMA_POU.md
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { prisma } from '../src/shared/prisma.js'

const CSV = resolve(process.cwd(), '../../Doc/Referencias/POU/POU_DECRETO_315-22_y_modificaciones_-_HISTORICO__ULTIMO_ANEXO.csv')

// Nombre del hospital en el anexo → sigla (se busca la palabra clave en el nombre).
const SIGLA_POR_NOMBRE: [string, string][] = [
  ['ÁLVAREZ', 'HGATA'], ['RAMOS MEJÍA', 'HGARM'], ['ZUBIZARRETA', 'HGAZ'], ['ARGERICH', 'HGACA'], ['DURAND', 'HGACD'],
  ['GRIERSON', 'HGACG'], ['PIROVANO', 'HGAIP'], ['SANTOJANNI', 'HGADS'], ['FERNANDEZ', 'HGAJAF'], ['RIVADAVIA', 'HBR'],
  ['PENNA', 'HGAP'], ['PIÑERO', 'HGAPP'], ['TORNÚ', 'HGAT'], ['VELEZ SARSFIELD', 'HGAVS'], ['ELIZALDE', 'HGNPE'],
  ['GUTIERREZ', 'HGNRG'], ['BORDA', 'HNJTB'], ['TOBAR GARCÍA', 'HIJCTG'], ['ALVEAR', 'HEPTA'], ['MOYANO', 'HNBM'],
  ['CARRILLO', 'HO'], ['DUEÑAS', 'HMO'], ['LAGLEYZE', 'HOPL'], ['IREP', 'IRPS'], ['QUEMADOS', 'HQ'], ['QUINQUELA', 'HOI'],
  ['SANTA LUCÍA', 'HSL'], ['SARDÁ', 'HMIRS'], ['UDAONDO', 'HBU'], ['FERRER', 'HRRMF'], ['CURIE', 'HMOMC'], ['MUÑIZ', 'HIFJM'],
  ['ROCCA', 'HRR'],
]

// Clave de la norma semanal (dim_pou_ocupacion) y de los cargos POU, cuando la regla general no alcanza.
const CLAVE_POU_EXCEPCIONES: Record<string, [string, string]> = {
  'HGACG|RADIODIAGNOSTICO O DIAGNOSTICO POR IMAGENES': ['especialista en la guardia medico', 'diagnostico por imagenes'],
  'HRR|FONOAUDIOLOGO/A': ['profesional de la salud', 'fonoaudiologia'],
  'HRR|TERAPISTA OCUPACIONAL': ['profesional de la salud', 'terapia ocupacional'],
  'HRR|ORTOPEDIA Y TRAUMATOLOGIA': ['profesional de la salud', 'ortopedia y traumatologia'],
}

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const low = (s: string) => sinAcentos(s).toLowerCase().replace(/\s+/g, ' ').trim()

function parseCsvLine(line: string): string[] {
  const out: string[] = []; let cur = ''; let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') q = false; else cur += c }
    else if (c === '"') q = true
    else if (c === ',') { out.push(cur); cur = '' }
    else cur += c
  }
  out.push(cur); return out
}

interface Fila { perfil: string; especialidad: string; diaria: number; semanal: number }
interface Hospital { nombre: string; grupo: string; sigla: string; filas: Fila[]; total: { d: number; s: number } | null }

function leerAnexo(): Hospital[] {
  const hs: Hospital[] = []
  let grupo = '', h: Hospital | null = null
  for (const raw of readFileSync(CSV, 'utf8').split(/\r?\n/).slice(1)) {
    if (!raw.trim()) continue
    const [, b = '', c = '', d = '', e = '', f = ''] = parseCsvLine(raw)
    if (b.startsWith('HOSPITALES')) { grupo = b.trim(); continue }
    if (b.startsWith('DOTACIONES')) continue
    if (c && !d && !e && c !== 'PERFIL') {
      const m = SIGLA_POR_NOMBRE.find(([k]) => c.toUpperCase().includes(k))
      if (!m) throw new Error(`Hospital sin sigla: ${c}`)
      h = { nombre: c.trim(), grupo, sigla: m[1], filas: [], total: null }; hs.push(h); continue
    }
    if (c === 'PERFIL' || e.startsWith('Dotaci')) continue
    if (!h) continue
    if (!c && !d && e !== '') { h.total = { d: Number(e), s: Number(f || 0) }; continue }
    if (!c) continue
    // «JEFE / UNIDAD» (Durand) es Jefe de UNIDAD; las jefaturas no llevan especialidad.
    let perfil = c.trim(), especialidad = d.trim()
    if (perfil === 'JEFE' && especialidad === 'UNIDAD') { perfil = 'Jefe de UNIDAD'; especialidad = '' }
    if (/^jefe de secci/i.test(perfil)) perfil = 'Jefe de SECCIÓN'
    h.filas.push({ perfil, especialidad, diaria: Number(e || 0), semanal: Number(f || 0) })
  }
  return hs
}

function clavePou(sigla: string, f: Fila): [string, string] {
  const exc = CLAVE_POU_EXCEPCIONES[`${sigla}|${f.especialidad}`]
  if (exc) return exc
  if (/^jefe de unidad/i.test(f.perfil)) return ['jefe de unidad', 'jefe de unidad']
  if (/^jefe de secci/i.test(f.perfil)) return ['jefe de seccion', 'jefe de seccion']
  switch (f.perfil) {
    case 'Médico/a': return ['profesional de la guardia medico', 'sin especialidad']
    case 'Médico/a con Especialidad en': return ['especialista en la guardia medico', low(f.especialidad)]
    case 'Profesional': return ['profesional de la salud', low(f.especialidad)]
    case 'Técnico/a en': return ['tecnico/a de la salud', low(f.especialidad)]
    default: throw new Error(`Perfil desconocido: ${f.perfil}`)
  }
}

async function main() {
  const aplicar = process.argv.includes('--aplicar')
  const hs = leerAnexo()
  for (const h of hs) {
    const d = h.filas.reduce((a, r) => a + r.diaria, 0), s = h.filas.reduce((a, r) => a + r.semanal, 0)
    if (!h.total || h.total.d !== d || h.total.s !== s) throw new Error(`Totales no cuadran en ${h.nombre}`)
  }
  const filas = hs.flatMap((h, ih) => h.filas.map((f, i) => {
    const [perfilPou, especialidadPou] = clavePou(h.sigla, f)
    return {
      sigla: h.sigla, grupo: h.grupo, nombreHospital: h.nombre, ordenHospital: ih + 1,
      perfil: f.perfil, especialidad: f.especialidad, perfilPou, especialidadPou,
      dotacionDiaria: f.diaria, dotacionSemanal: f.semanal, orden: i + 1,
    }
  }))
  // Contra la norma semanal (informativa)
  const semanal = await prisma.dimPouOcupacion.findMany({ select: { sigla: true, perfil: true, especialidad: true, dotacionDiaria: true, dotacionSem: true } })
  const k = (s: string, p: string, e: string) => `${s}|${low(p)}|${low(e)}`
  const mapaSem = new Map(semanal.map((r) => [k(r.sigla, r.perfil, r.especialidad), r]))
  const claves = new Set(filas.map((f) => k(f.sigla, f.perfilPou, f.especialidadPou)))
  const sinSemanal = filas.filter((f) => !mapaSem.has(k(f.sigla, f.perfilPou, f.especialidadPou)))
  const distintas = filas.filter((f) => {
    const r = mapaSem.get(k(f.sigla, f.perfilPou, f.especialidadPou))
    return r && ((r.dotacionDiaria ?? 0) !== f.dotacionDiaria || (r.dotacionSem ?? 0) !== f.dotacionSemanal)
  })
  const soloSemanal = semanal.filter((r) => !claves.has(k(r.sigla, r.perfil, r.especialidad)))
  console.log(`Hospitales: ${hs.length} · filas: ${filas.length}`)
  console.log(`Sin fila en la semanal: ${sinSemanal.length}`); sinSemanal.forEach((f) => console.log('  ', f.sigla, f.perfil, f.especialidad))
  console.log(`Dotación distinta a la semanal: ${distintas.length}`); distintas.forEach((f) => console.log('  ', f.sigla, f.perfilPou, f.especialidadPou))
  console.log(`Solo en la semanal: ${soloSemanal.length}`); soloSemanal.forEach((r) => console.log('  ', r.sigla, r.perfil, r.especialidad, r.dotacionDiaria, r.dotacionSem))
  if (!aplicar) { console.log('Simulación: no se escribió nada (usar --aplicar).'); return }

  if (await prisma.dimPouNormaVersion.count() > 0) throw new Error('Ya hay versiones de la norma POU cargadas')
  await prisma.$transaction(async (tx) => {
    const v = await tx.dimPouNormaVersion.create({
      data: {
        numero: 1, estado: 'vigente',
        resolucion: 'RESOL-2026-3286-GCABA-MSGC', resolucionGedo: 'RS-2026-35826907-GCABA-MSGC',
        anexoIf: 'IF-2026-35805870-GCABA-DGAYDRH', expediente: 'EX-2026-32260736-GCABA-DGAYDRH',
        fechaResolucion: new Date('2026-08-07'), vigenteDesde: new Date('2026-08-07'),
        observaciones: 'Norma de partida (carga inicial desde el Anexo I). Deja sin efecto la Resolución 541/MSGC/26.',
      },
    })
    await tx.dimPouNormaFila.createMany({ data: filas.map((f) => ({ ...f, versionId: v.id })) })
    console.log(`Versión 1 vigente creada (${v.id}) con ${filas.length} filas.`)
  }, { timeout: 60_000 })
}

main().catch((e) => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
