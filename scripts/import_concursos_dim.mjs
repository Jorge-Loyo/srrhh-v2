// import_concursos_dim.mjs
// Importa concursos activos del Excel al esquema dim_concurso / dim_concurso_cph / dim_concurso_ceetps
// Join por codigo_cargo normalizado -> dim_cargos.codigo_cargo
// Idempotente: upsert por ee_concurso (CPH) o expediente_concurso (CEETPS)
//
// Uso:
//   DATABASE_URL='...' XLSX_PATH='/ruta/al/archivo.xlsx' node scripts/import_concursos_dim.mjs [--dry-run]

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const XLSX_PATH = process.env.XLSX_PATH
  ?? path.join(ROOT, 'Doc', 'Referencias', 'Archivo_de_concursos_15-11 (3).xlsx')
const DRY_RUN = process.argv.includes('--dry-run')

// ─── Cargar xlsx ──────────────────────────────────────────────────────────────
async function loadXLSX() {
  const pnpmDir = path.join(ROOT, 'node_modules', '.pnpm')
  if (fs.existsSync(pnpmDir)) {
    for (const e of fs.readdirSync(pnpmDir)) {
      if (/^xlsx@/.test(e)) {
        const p = path.join(pnpmDir, e, 'node_modules', 'xlsx', 'xlsx.mjs')
        if (fs.existsSync(p)) return await import(pathToFileURL(p).href)
      }
    }
  }
  throw new Error('xlsx no encontrado en pnpm store')
}

// ─── Cargar Prisma client ─────────────────────────────────────────────────────
async function loadPrisma() {
  const candidates = [
    path.join(ROOT, 'apps', 'api', 'node_modules', '@prisma', 'client', 'index.js'),
    path.join(ROOT, 'node_modules', '@prisma', 'client', 'index.js'),
  ]
  const pnpmDir = path.join(ROOT, 'node_modules', '.pnpm')
  if (fs.existsSync(pnpmDir)) {
    for (const e of fs.readdirSync(pnpmDir)) {
      if (/^@prisma\+client@/.test(e)) {
        candidates.push(path.join(pnpmDir, e, 'node_modules', '@prisma', 'client', 'index.js'))
      }
    }
  }
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      const mod = await import(pathToFileURL(c).href)
      return mod.PrismaClient ?? mod.default?.PrismaClient
    }
  }
  throw new Error('PrismaClient no encontrado.\n' + candidates.join('\n'))
}

// ─── Normalización de código cargo ───────────────────────────────────────────
// Reglas verificadas contra dim_cargos en laboratorio:
//   CPH-P-10676    -> CPH-P-010676   (pad 6)
//   CPH-G-06552    -> CPH-G-006552   (pad 6)
//   CPH-J-POF-NNN  -> CPH-J-P-NNNNNN (POF->P, pad 6)
//   CPH-J-POU-NNN  -> CPH-J-G-NNNNNN (POU->G, pad 6)
//   ENF-ATP-NNN    -> ATP-NNNNNN     (ATP es acrónimo propio, pad 6)
//   TEC-NNN        -> TEC-NNNNNN     (pad 6)
//   SGAII-NNN      -> SGAII-NNNNNN   (pad 6)
function normalizarCodigo(raw) {
  if (!raw || typeof raw !== 'string') return null
  const s = raw.trim()
  if (!s || s === '-' || s === '--') return null

  const mJPof = s.match(/^CPH-J-POF-(\d+)$/i)
  if (mJPof) return `CPH-J-P-${mJPof[1].padStart(6, '0')}`

  const mJPou = s.match(/^CPH-J-POU-(\d+)$/i)
  if (mJPou) return `CPH-J-G-${mJPou[1].padStart(6, '0')}`

  const mEnfAtp = s.match(/^ENF-ATP-(\d+)$/i)
  if (mEnfAtp) return `ATP-${mEnfAtp[1].padStart(6, '0')}`

  // Patron generico: uno o mas segmentos de letras separados por guion + numero final
  const mGeneric = s.match(/^((?:[A-Z]+-){1,3})(\d+)$/i)
  if (mGeneric) return `${mGeneric[1].toUpperCase()}${mGeneric[2].padStart(6, '0')}`

  return s.toUpperCase()
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function parseFecha(v) {
  if (!v || v === '-' || v === '--' || v === '1' || v === 'True' || v === 'False') return null
  if (typeof v === 'number') {
    if (v > 40000 && v < 55000) {
      const ms = Date.UTC(1899, 11, 30) + Math.round(v) * 86400000
      const iso = new Date(ms).toISOString().slice(0, 10)
      return iso === '1900-01-01' ? null : new Date(iso)
    }
    return null
  }
  const s = String(v).trim()
  if (!s || s === '-' || s === '--') return null
  const mIso = s.match(/^(\d{4}-\d{2}-\d{2})/)
  if (mIso) return mIso[1] === '1900-01-01' ? null : new Date(mIso[1])
  const mDmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (mDmy) {
    let y = parseInt(mDmy[3])
    if (y < 100) y += 2000
    return new Date(`${y}-${mDmy[2].padStart(2, '0')}-${mDmy[1].padStart(2, '0')}`)
  }
  return null
}

function txt(v) {
  if (v === null || v === undefined) return null
  if (v === '-' || v === '--' || v === 'False' || v === 'True' || v === '1') return null
  const s = String(v).replace(/\s+/g, ' ').trim()
  return s || null
}

// ─── Mapeo de estados ─────────────────────────────────────────────────────────
function mapearEstadoCph(subEstadoRaw, estadoRaw) {
  const sub = txt(subEstadoRaw) ?? ''
  const est = txt(estadoRaw) ?? ''
  if (est.toUpperCase() === 'FINALIZADO' || sub.toUpperCase().includes('DESIGNADO')) {
    return { estado: 'finalizado', subEstado: sub || null }
  }
  if (!sub) return { estado: 'no_iniciado', subEstado: null }
  return { estado: 'activo', subEstado: sub }
}

function mapearEstadoCeetps(estadoRaw) {
  const s = txt(estadoRaw) ?? ''
  if (s.toUpperCase().includes('FINALIZADO') || s.includes('8 -')) return 'finalizado'
  if (!s || s.includes('0-')) return 'no_iniciado'
  return 'activo'
}

// Sub-estados CPH que indican que el cargo ya está en concurso activo (post-sorteo)
const SUB_ESTADOS_CONCURSO = new Set([
  'B-SORTEO DE JURADO', 'C-DISPO DE LLAMADO', 'D-ETAPA EVAL',
  'E-ORDEN DE MERITO', 'F-IFACS', 'G-INSAL', 'H-DESIERTO',
  'I-DESIGNACION', 'J-DOCUMENTACION', 'K-RESOLUCION',
  'L-CARGO SIAL', 'M-DESIGNADO', 'N-DESIGNADO', 'Q-DESIERTO',
])
function subEstadoCargoDim(subEstadoExcel) {
  return SUB_ESTADOS_CONCURSO.has((subEstadoExcel ?? '').toUpperCase()) ? 'Concurso' : 'Vacante'
}

function motivoOrigen(tip1, tip2) {
  const t = ((tip1 ?? '') + ' ' + (tip2 ?? '')).toLowerCase()
  if (t.includes('baja') || t.includes('ampliacion') || t.includes('ampliación')) return 'alta_por_baja'
  return 'nuevo_cargo'
}

// ─── Leer hoja con headers en fila 1 (fila 0 es el título de la hoja) ────────
function leerHoja(XLSX, ws) {
  const allRows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: true, header: 1 })
  // Buscar la fila que contiene 'CÓDIGO DE CARGO' (puede estar en fila 0 o 1)
  let headerIdx = -1
  for (let i = 0; i < Math.min(5, allRows.length); i++) {
    if (allRows[i].some(c => String(c).includes('CÓDIGO DE CARGO'))) {
      headerIdx = i
      break
    }
  }
  if (headerIdx === -1) return null

  const headers = allRows[headerIdx]
  const codigoIdx = headers.findIndex(h => String(h).includes('CÓDIGO DE CARGO'))

  const dataRows = allRows
    .slice(headerIdx + 1)
    .filter(r => String(r[codigoIdx] ?? '').trim().length > 3)
    .map(r => {
      const obj = {}
      headers.forEach((h, i) => { obj[String(h)] = r[i] ?? '' })
      return obj
    })

  return { headers, dataRows }
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  const dbUrl = process.env.DATABASE_URL
  if (!dbUrl) throw new Error('DATABASE_URL no definida')

  const XLSX = await loadXLSX()
  const PrismaClient = await loadPrisma()
  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } })

  console.log(`Leyendo: ${XLSX_PATH}`)
  const buf = fs.readFileSync(XLSX_PATH)
  const wb = XLSX.read(buf, { type: 'buffer', raw: true })
  console.log('Hojas:', wb.SheetNames.join(', '))

  // Cargar dim_cargos en memoria para join rápido
  console.log('\nCargando dim_cargos...')
  const dimCargos = await prisma.$queryRaw`
    SELECT codigo_cargo, efector, codigo_registro, estado, sub_estado, literal_puesto, especialidad_cargo
    FROM dim_cargos`
  const cargosMap = new Map(dimCargos.map(r => [r.codigo_cargo, r]))
  console.log(`  ${cargosMap.size} cargos cargados`)

  const efectoresRows = await prisma.$queryRaw`SELECT sigla FROM dim_efectores`
  const efectoresSet = new Set(efectoresRows.map(r => r.sigla))
  console.log(`  ${efectoresSet.size} efectores`)

  const stats = { procesadas: 0, creadas: 0, actualizadas: 0, rechazadas: 0, sinCargo: 0, vacantes: 0 }
  const rechazos = []

  // ─── Upsert dim_concurso + extensión ───────────────────────────────────────
  async function upsert({ tipo, motivoOrig, efector, codigoRegistro, literalPuesto,
    especialidad, codigoCargo, estado, observaciones, fechaInicio, cphData, ceetpsData, subEstado }) {

    const eeKey = tipo === 'cph' ? cphData?.ee_concurso : ceetpsData?.expediente_concurso

    // Idempotencia: buscar por expediente, o por codigo_cargo si no hay expediente
    let existenteId = null
    if (eeKey) {
      if (tipo === 'cph') {
        const rows = await prisma.$queryRaw`
          SELECT dc.id FROM dim_concurso dc
          JOIN dim_concurso_cph dcc ON dcc.concurso_id = dc.id
          WHERE dcc.ee_concurso = ${eeKey} LIMIT 1`
        existenteId = rows[0]?.id ?? null
      } else {
        const rows = await prisma.$queryRaw`
          SELECT dc.id FROM dim_concurso dc
          JOIN dim_concurso_ceetps dce ON dce.concurso_id = dc.id
          WHERE dce.expediente_concurso = ${eeKey} LIMIT 1`
        existenteId = rows[0]?.id ?? null
      }
    }
    // Fallback: buscar por codigo_cargo (para registros sin expediente aún)
    if (!existenteId && codigoCargo) {
      const rows = await prisma.$queryRaw`
        SELECT id FROM dim_concurso
        WHERE codigo_cargo = ${codigoCargo} AND tipo = ${tipo}::"TipoConcurso" LIMIT 1`
      existenteId = rows[0]?.id ?? null
    }

    if (existenteId) {
      await prisma.$executeRaw`
        UPDATE dim_concurso SET estado = ${estado},
          fecha_inicio = COALESCE(fecha_inicio, ${fechaInicio}),
          updated_at = now()
        WHERE id = ${existenteId}::uuid`
      // Actualizar ee_baja en la tabla hijo si vino del Excel
      if (tipo === 'cph' && cphData?.ee_baja) {
        await prisma.$executeRaw`
          UPDATE dim_concurso_cph SET ee_baja = ${cphData.ee_baja},
            fecha_baja = COALESCE(${cphData.fecha_baja}, fecha_baja), updated_at = now()
          WHERE concurso_id = ${existenteId}::uuid`
      }
      if (tipo === 'ceetps' && ceetpsData?.ee_baja) {
        await prisma.$executeRaw`
          UPDATE dim_concurso_ceetps SET ee_baja = ${ceetpsData.ee_baja},
            fecha_baja = COALESCE(${ceetpsData.fecha_baja}, fecha_baja), updated_at = now()
          WHERE concurso_id = ${existenteId}::uuid`
      }
      stats.actualizadas++
      return
    }

    // INSERT dim_concurso
    const ins = await prisma.$queryRaw`
      INSERT INTO dim_concurso
        (tipo, motivo_origen, efector, codigo_registro, literal_puesto,
         especialidad, codigo_cargo, estado, fecha_inicio, observaciones, updated_at)
      VALUES (
        ${tipo}::"TipoConcurso",
        ${motivoOrig},
        ${efector},
        ${codigoRegistro},
        ${literalPuesto},
        ${especialidad},
        ${codigoCargo},
        ${estado},
        ${fechaInicio},
        ${observaciones},
        now()
      )
      RETURNING id`
    const concursoId = ins[0].id

    if (tipo === 'cph' && cphData) {
      await prisma.$executeRaw`
        INSERT INTO dim_concurso_cph
          (concurso_id, ee_baja, fecha_baja, ee_concurso, fecha_ee_concurso,
           fecha_autorizacion, sub_estado, sub_estado_3, updated_at)
        VALUES (
          ${concursoId}::uuid,
          ${cphData.ee_baja},
          ${cphData.fecha_baja},
          ${cphData.ee_concurso},
          ${cphData.fecha_ee_concurso},
          ${cphData.fecha_autorizacion},
          ${cphData.sub_estado},
          ${cphData.sub_estado_3},
          now()
        )
        ON CONFLICT (concurso_id) DO UPDATE SET
          ee_baja = EXCLUDED.ee_baja,
          ee_concurso = COALESCE(EXCLUDED.ee_concurso, dim_concurso_cph.ee_concurso),
          sub_estado = EXCLUDED.sub_estado,
          sub_estado_3 = EXCLUDED.sub_estado_3,
          updated_at = now()`
    }

    if (tipo === 'ceetps' && ceetpsData) {
      await prisma.$executeRaw`
        INSERT INTO dim_concurso_ceetps
          (concurso_id, ee_baja, fecha_baja, expediente_concurso, fecha_caratulacion,
           if_autorizacion, fecha_autorizacion, sub_estado, updated_at)
        VALUES (
          ${concursoId}::uuid,
          ${ceetpsData.ee_baja},
          ${ceetpsData.fecha_baja},
          ${ceetpsData.expediente_concurso},
          ${ceetpsData.fecha_caratulacion},
          ${ceetpsData.if_autorizacion},
          ${ceetpsData.fecha_autorizacion},
          ${ceetpsData.sub_estado},
          now()
        )
        ON CONFLICT (concurso_id) DO UPDATE SET
          ee_baja = COALESCE(EXCLUDED.ee_baja, dim_concurso_ceetps.ee_baja),
          expediente_concurso = COALESCE(EXCLUDED.expediente_concurso, dim_concurso_ceetps.expediente_concurso),
          sub_estado = EXCLUDED.sub_estado,
          updated_at = now()`
    }

    // Actualizar sub_estado del cargo en dim_cargos
    await prisma.$executeRaw`
      UPDATE dim_cargos SET sub_estado = ${subEstado}
      WHERE codigo_cargo = ${codigoCargo}`

    stats.creadas++
  }

  // ─── Procesar hoja CPH ────────────────────────────────────────────────────
  async function procesarCph(sheetName) {
    const ws = wb.Sheets[sheetName]
    if (!ws) { console.log(`[SKIP] '${sheetName}' no encontrada`); return }

    const resultado = leerHoja(XLSX, ws)
    if (!resultado) { console.log(`[SKIP] '${sheetName}': sin fila de headers`); return }
    const { dataRows } = resultado
    console.log(`\n[${sheetName}] ${dataRows.length} filas`)

    for (const row of dataRows) {
      stats.procesadas++
      const codigoRaw = String(row['CÓDIGO DE CARGO (SEGUIMIENTO)'] ?? '').trim()
      const situacion = String(row['SITUACIÓN EN EL SEGUIMIENTO 15-11'] ?? '').trim()
      const codigoCargo = normalizarCodigo(codigoRaw)

      if (!codigoCargo) {
        stats.rechazadas++
        rechazos.push({ hoja: sheetName, raw: codigoRaw, motivo: 'código vacío' })
        continue
      }

      const cargo = cargosMap.get(codigoCargo)
      if (!cargo) {
        stats.sinCargo++
        rechazos.push({ hoja: sheetName, raw: codigoRaw, norm: codigoCargo, motivo: 'no en dim_cargos' })
        continue
      }

      if (!efectoresSet.has(cargo.efector)) {
        stats.rechazadas++
        rechazos.push({ hoja: sheetName, raw: codigoRaw, motivo: `efector '${cargo.efector}' no en dim_efectores` })
        continue
      }

      if (situacion === 'Vacante a validar') {
        if (!DRY_RUN) {
          await prisma.$executeRaw`UPDATE dim_cargos SET sub_estado = 'Vacante' WHERE codigo_cargo = ${codigoCargo}`
        }
        stats.vacantes++
        continue
      }

      // SUB ESTADO puede tener salto de línea en el header del xlsx
      const subEstadoKey = Object.keys(row).find(k => k.replace(/\s+/g, ' ').trim() === 'SUB ESTADO')
      const subEstadoExcel = txt(subEstadoKey ? row[subEstadoKey] : '')
      const estadoExcel = txt(row['ESTADO'] ?? '')
      const { estado, subEstado } = mapearEstadoCph(subEstadoExcel, estadoExcel)

      if (DRY_RUN) {
        console.log(`  [DRY] ${codigoCargo} | ${cargo.efector} | ${estado} | ${subEstado ?? '-'}`)
        stats.creadas++
        continue
      }

      try {
        await upsert({
          tipo: 'cph',
          motivoOrig: motivoOrigen(
            txt(row['TIPIFICADOR 1 (ORIGEN)'] ?? row['TIPIFICADOR 1 (ORIGEN) '] ?? ''),
            txt(row['TIPIFICADOR 2'] ?? '')
          ),
          efector: cargo.efector,
          codigoRegistro: cargo.codigo_registro ?? '',
          literalPuesto: cargo.literal_puesto ?? '',
          especialidad: cargo.especialidad_cargo ?? null,
          codigoCargo,
          estado,
          observaciones: null,
          fechaInicio: parseFecha(row['FECHA BAJA']),
          cphData: {
            ee_baja: txt(row['EE BAJA/ AMPLIACION']),
            fecha_baja: parseFecha(row['FECHA BAJA']),
            ee_concurso: txt(row['EE CONCURSO']),
            fecha_ee_concurso: null,
            fecha_autorizacion: null,
            sub_estado: subEstado,
            sub_estado_3: txt(row['SUB ESTADO3'] ?? row['SUB ESTADO 3'] ?? null),
          },
          ceetpsData: null,
          subEstado: subEstadoCargoDim(subEstadoExcel),
        })
      } catch (e) {
        stats.rechazadas++
        rechazos.push({ hoja: sheetName, raw: codigoRaw, motivo: e.message?.slice(0, 150) })
      }
    }
  }

  // ─── Procesar hoja CEETPS ─────────────────────────────────────────────────
  async function procesarCeetps(sheetName) {
    const ws = wb.Sheets[sheetName]
    if (!ws) { console.log(`[SKIP] '${sheetName}' no encontrada`); return }

    const resultado = leerHoja(XLSX, ws)
    if (!resultado) { console.log(`[SKIP] '${sheetName}': sin fila de headers`); return }
    const { dataRows } = resultado
    console.log(`\n[${sheetName}] ${dataRows.length} filas`)

    for (const row of dataRows) {
      stats.procesadas++
      const codigoRaw = String(row['CÓDIGO DE CARGO (SEGUIMIENTO)'] ?? '').trim()
      const situacion = String(row['SITUACIÓN EN EL SEGUIMIENTO 15-11'] ?? '').trim()
      const codigoCargo = normalizarCodigo(codigoRaw)

      if (!codigoCargo) {
        stats.rechazadas++
        rechazos.push({ hoja: sheetName, raw: codigoRaw, motivo: 'código vacío' })
        continue
      }

      const cargo = cargosMap.get(codigoCargo)
      if (!cargo) {
        stats.sinCargo++
        rechazos.push({ hoja: sheetName, raw: codigoRaw, norm: codigoCargo, motivo: 'no en dim_cargos' })
        continue
      }

      if (!efectoresSet.has(cargo.efector)) {
        stats.rechazadas++
        rechazos.push({ hoja: sheetName, raw: codigoRaw, motivo: `efector '${cargo.efector}' no en dim_efectores` })
        continue
      }

      if (situacion === 'Vacante a validar') {
        if (!DRY_RUN) {
          await prisma.$executeRaw`UPDATE dim_cargos SET sub_estado = 'Vacante' WHERE codigo_cargo = ${codigoCargo}`
        }
        stats.vacantes++
        continue
      }

      const estadoExcel = txt(row['ESTADO CONCURSO'] ?? '')
      const estado = mapearEstadoCeetps(estadoExcel)

      if (DRY_RUN) {
        console.log(`  [DRY] ${codigoCargo} | ${cargo.efector} | ${estado} | ${estadoExcel ?? '-'}`)
        stats.creadas++
        continue
      }

      try {
        await upsert({
          tipo: 'ceetps',
          motivoOrig: motivoOrigen(txt(row['MOTIVO BAJA'] ?? row['MOTIVO DE BAJA'] ?? ''), ''),
          efector: cargo.efector,
          codigoRegistro: cargo.codigo_registro ?? '',
          literalPuesto: cargo.literal_puesto ?? '',
          especialidad: cargo.especialidad_cargo ?? null,
          codigoCargo,
          estado,
          observaciones: txt(row['OBSERVACIONES']),
          fechaInicio: parseFecha(row['FECHA DE BAJA / AMPLIACION']),
          cphData: null,
          ceetpsData: {
            ee_baja: txt(row['EX BAJA/AMPLIACION']),
            fecha_baja: parseFecha(row['FECHA DE BAJA / AMPLIACION']),
            expediente_concurso: txt(row['EXPEDIENTE CONCURSO']),
            fecha_caratulacion: parseFecha(
              row['FECHA GENERACION EE'] ?? row['FECHA CARATULACIÓN EE CONCURSO'] ?? null
            ),
            if_autorizacion: txt(row['IF AUTORIZACION']),
            fecha_autorizacion: parseFecha(row['FECHA AUTORIZACION']),
            sub_estado: estadoExcel || null,
          },
          subEstado: (estado === 'activo' || estado === 'finalizado') ? 'Concurso' : 'Vacante',
        })
      } catch (e) {
        stats.rechazadas++
        rechazos.push({ hoja: sheetName, raw: codigoRaw, motivo: e.message?.slice(0, 150) })
      }
    }
  }

  // ─── Ejecutar por hoja ────────────────────────────────────────────────────
  await procesarCph('CPH POF')
  await procesarCph('CPH POU')
  await procesarCph('CPH JEFES')
  await procesarCeetps('ENFERMERIA')
  await procesarCeetps('TECNICOS')
  await procesarCeetps('CAP ANEXO 2')

  await prisma.$disconnect()

  // ─── Resumen ──────────────────────────────────────────────────────────────
  console.log('\n========== RESUMEN ==========')
  console.log(`Modo              : ${DRY_RUN ? 'DRY RUN (sin cambios)' : 'REAL'}`)
  console.log(`Procesadas        : ${stats.procesadas}`)
  console.log(`Creadas           : ${stats.creadas}`)
  console.log(`Actualizadas      : ${stats.actualizadas}`)
  console.log(`Vacantes marcadas : ${stats.vacantes}`)
  console.log(`Sin cargo en dim  : ${stats.sinCargo}`)
  console.log(`Rechazadas        : ${stats.rechazadas}`)
  console.log('=============================')

  if (rechazos.length) {
    const logPath = path.join(ROOT, `import_concursos_rechazos_${new Date().toISOString().slice(0, 10)}.log`)
    fs.writeFileSync(logPath, rechazos.map(r => JSON.stringify(r)).join('\n'))
    console.log(`\nLog de rechazos: ${logPath}`)
    console.log('Primeros 20 rechazos:')
    rechazos.slice(0, 20).forEach(r => console.log(' ', JSON.stringify(r)))
  }
}

main().catch(err => { console.error('ERROR:', err.message); process.exit(1) })
