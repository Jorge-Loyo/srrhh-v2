import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

// buscar xlsx en pnpm store
const pnpmDir = path.join(ROOT, 'node_modules', '.pnpm')
let xlsxPath = null
if (fs.existsSync(pnpmDir)) {
  for (const e of fs.readdirSync(pnpmDir)) {
    if (/^xlsx@/.test(e)) {
      const p = path.join(pnpmDir, e, 'node_modules', 'xlsx', 'xlsx.js')
      if (fs.existsSync(p)) { xlsxPath = p; break }
    }
  }
}
if (!xlsxPath) { console.log('xlsx no encontrado'); process.exit(1) }

const { default: XLSX } = await import(new URL('file://' + xlsxPath).href)

const xlsxFile = path.join(ROOT, 'Doc', 'Referencias', 'Archivo_de_concursos_15-11 (3).xlsx')
const wb = XLSX.readFile(xlsxFile)
console.log('=== HOJAS ===', wb.SheetNames)

for (const name of wb.SheetNames) {
  const ws = wb.Sheets[name]
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:A1')
  console.log(`\n=== HOJA: ${name} | Filas: ${range.e.r + 1} | Cols: ${range.e.c + 1} ===`)
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, range: 0, defval: '' })
  if (rows[0]) console.log('  Headers:', JSON.stringify(rows[0]))
  // primeras 3 filas de datos
  for (let i = 1; i <= Math.min(3, rows.length - 1); i++) {
    console.log(`  Fila${i}:`, JSON.stringify(rows[i]))
  }
}
