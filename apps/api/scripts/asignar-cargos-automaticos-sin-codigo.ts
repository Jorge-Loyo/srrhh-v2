/**
 * Crea el cargo automático de las actividades abiertas del padrón vigente que no tienen cargo en
 * dim_cargos y son de carreras NO gestionadas (misma lógica que corre al final de cada carga de Cargos Salud).
 * Las de carreras gestionadas no se tocan: quedan en Incidencias > Puestos sin cargo.
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/asignar-cargos-automaticos-sin-codigo.ts                     # DRY-RUN
 *   DATABASE_URL=... npx tsx scripts/asignar-cargos-automaticos-sin-codigo.ts --apply --host=<parte del host>
 *
 * Dry-run: solo lectura; escribe la propuesta en .agents/backups/<fecha>_cargos_automaticos_propuesta.csv.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { prisma } from '../src/shared/prisma.js'
import {
  aplicarCargosAutomaticosSinCodigo,
  proponerCargosAutomaticosSinCodigo,
} from '../src/modules/carga-semanal/procesadores/cargoAutomaticoSinCodigo.js'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const HOST = args.find((a) => a.startsWith('--host='))?.slice('--host='.length)
const BACKUPS = fileURLToPath(new URL('../../../.agents/backups/', import.meta.url))
const FECHA = new Date().toISOString().slice(0, 10)

function csv(filas: Record<string, unknown>[]): string {
  if (!filas.length) return ''
  const cols = Object.keys(filas[0]!)
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [cols.join(','), ...filas.map((f) => cols.map((c) => esc(f[c])).join(','))].join('\n') + '\n'
}

const url = process.env.DATABASE_URL ?? ''
if (APPLY && (!HOST || !url.includes(HOST))) {
  console.error('--apply requiere --host=<parte del host> que coincida con DATABASE_URL')
  process.exit(1)
}

const propuesta = await proponerCargosAutomaticosSinCodigo()
mkdirSync(BACKUPS, { recursive: true })
const archivo = `${BACKUPS}${FECHA}_cargos_automaticos_${APPLY ? 'aplicado' : 'propuesta'}.csv`
writeFileSync(archivo, csv(propuesta as unknown as Record<string, unknown>[]))
const porCarrera = new Map<string, number>()
for (const p of propuesta) porCarrera.set(`CR ${p.codigoRegistro} → ${p.codigoCargo.replace(/-\d+$/, '')}`, (porCarrera.get(`CR ${p.codigoRegistro} → ${p.codigoCargo.replace(/-\d+$/, '')}`) ?? 0) + 1)
console.log(`${APPLY ? 'APLICAR' : 'DRY-RUN'}: ${propuesta.length} actividades sin cargo de carreras no gestionadas`)
for (const [k, n] of [...porCarrera].sort()) console.log(`  ${n}  ${k}`)
console.log(`propuesta: ${archivo}`)
if (APPLY) {
  const vinculadas = await aplicarCargosAutomaticosSinCodigo(propuesta)
  const resto = await proponerCargosAutomaticosSinCodigo()
  console.log(`vinculadas: ${vinculadas}; quedan sin cargo (no gestionadas): ${resto.length}`)
}
await prisma.$disconnect()
