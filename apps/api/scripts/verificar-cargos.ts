/**
 * Verificación de cargos, SOLO LECTURA: parsea el Excel MSGC, lee el sistema, compara e imprime totales.
 * No persiste nada.
 *   DATABASE_URL=... npx tsx scripts/verificar-cargos.ts <ruta.xlsx>
 */
import { readFileSync } from 'node:fs'
import { prisma } from '../src/shared/prisma.js'
import { parsearSeguimientoCargos } from '../src/modules/actualizadores/cargos/parse-excel.js'
import { cargarSistema } from '../src/modules/actualizadores/cargos/cargar-sistema.js'
import { compararCargos } from '../src/modules/actualizadores/cargos/comparar.js'
import { ETIQUETAS_CATEGORIA, GRAVES, type CategoriaCargos } from '../src/modules/actualizadores/cargos/tipos.js'

async function main() {
  const ruta = process.argv[2]
  if (!ruta) throw new Error('Uso: tsx scripts/verificar-cargos.ts <ruta.xlsx>')
  const { cargos, retenciones, avisos } = parsearSeguimientoCargos(readFileSync(ruta))
  console.log(`Excel: ${cargos.length} filas de cargos, ${retenciones.length} retenciones`, avisos.length ? `avisos: ${avisos.join(' | ')}` : '')
  const sistema = await cargarSistema(prisma)
  console.log(`Sistema: ${sistema.cargos.length} cargos, ${sistema.actividades.length} actividades abiertas`)
  const { informe, items } = compararCargos({ excel: cargos, retenciones, sistema, avisos })
  const t = informe.totales as any
  const fila = (n: string, e: unknown, s: unknown) => console.log(`${n.padEnd(22)} sistema=${String(s).padStart(7)}  excel=${String(e).padStart(7)}`)
  console.log('\nTotales (sistema vs Excel)')
  fila('cargos', t.excel.total, t.sistema.total)
  fila('Estado Vigente', t.excel.vigentes, t.sistema.vigentes)
  fila('Estado En validación', t.excel.enValidacion, t.sistema.enValidacion)
  fila('Estado No vigente', t.excel.noVigente, t.sistema.noVigente)
  fila('Estado Vacante', t.excel.estadoVacante, t.sistema.estadoVacante)
  fila('Situación Ocupado', t.excel.ocupados, t.sistema.ocupados)
  fila('Situación Vacante', t.excel.vacantes, t.sistema.vacantes)
  fila('Vigente+Ocupado', t.excel.vigentesOcupados, t.sistema.vigentesOcupados)
  const v = informe.vacantes as any
  console.log(`Vacantes sin concurso: sistema=${v.sistemaSinConcurso} excel=${v.excelSinConcurso}; Excel por bloque:`, v.excelPorBloque)
  const p = informe.personas as any
  console.log(`\nPersonas (activo/retención/comisión): excel=${p.excel} sistema=${p.sistema} en ambos=${p.enAmbos}`)
  console.log(`id_sial_rol solo en un lado: ${p.soloExcel + p.soloSistema} (solo Excel ${p.soloExcel}, solo sistema ${p.soloSistema})`)
  console.log(`\nDiferencias: ${items.length} (graves ${informe.graves})`)
  const cat = Object.entries(informe.categorias as Record<string, { cantidad: number }>)
    .sort((a, b) => b[1].cantidad - a[1].cantidad).slice(0, 10)
  for (const [c, { cantidad }] of cat) {
    console.log(`  ${c.padEnd(20)} ${String(cantidad).padStart(7)} ${GRAVES.has(c as CategoriaCargos) ? '[GRAVE] ' : ''}${ETIQUETAS_CATEGORIA[c as CategoriaCargos]}`)
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
