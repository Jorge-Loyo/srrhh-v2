/**
 * B-19: corrige las fechas de baja cargadas con día/mes invertidos o nulas por el parseo
 * anterior de CARGO_HASTA (new Date(texto) sobre d/m/aaaa).
 *
 * Idempotente. Por defecto es DRY-RUN (solo lecturas, informa cuántas filas cambiaría).
 * Con --apply escribe, en una transacción.
 *
 *   cd apps/api
 *   DATABASE_URL=... npx tsx scripts/corregir_fechas_bajas_salud.ts <archivo.xlsx> [--sesion <uuid>] [--apply]
 *
 * Archivo esperado: Doc/Referencias/Archivos_semanales/Bajas_salud_20261122.xlsx
 * Sesión: si no se indica, se busca por nombre de archivo en dim_carga_archivos.
 *
 * Corrige:
 *  1) dim_puestos.puesto_hasta (distinto del valor correcto del archivo).
 *  2) dim_actividad_hechos: cierra las abiertas (fecha_hasta NULL) y corrige las cerradas con la
 *     fecha invertida (día<=12 intercambiado con mes). Solo si fecha_desde <= fecha correcta.
 *  3) dim_carga_padron_snapshot.cargo_hasta de la sesión.
 *  4) dim_actividad_hechos, fecha exacta: la ÚLTIMA actividad del id_sial_rol con
 *     fecha_desde <= fecha de baja queda con fecha_hasta = fecha de baja (las cerradas por la carga
 *     histórica quedaron a fin de mes). Al ser la última que empieza antes de la baja, ninguna
 *     actividad posterior empieza antes de esa fecha: no genera superposiciones.
 * No toca dim_incidencias (respeta B-12: no crea ni duplica incidencias).
 */
import { createRequire } from 'node:module'
import { basename } from 'node:path'
import { readFileSync } from 'node:fs'
import { Prisma, PrismaClient } from '@prisma/client'
import { parseFechaExcel } from '../src/shared/parseFechaExcel.js'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx')
const LOTE = 1000

const args = process.argv.slice(2)
const iSesion = args.indexOf('--sesion')
const sesionArg = iSesion >= 0 ? args[iSesion + 1] : undefined
const apply = args.includes('--apply')
const archivo = args.find((a, i) => !a.startsWith('--') && i !== (iSesion >= 0 ? iSesion + 1 : -1))
if (!archivo) { console.error('Uso: corregir_fechas_bajas_salud.ts <archivo.xlsx> [--sesion <uuid>] [--apply]'); process.exit(1) }

const ymd = (d: Date) => d.toISOString().slice(0, 10)

interface Baja { id: string; hasta: string; mal: string | null }

function leerBajas(path: string): Baja[] {
  const wb = XLSX.read(readFileSync(path), { type: 'buffer', cellDates: true })
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]!], { defval: null }) as Record<string, unknown>[]
  const porId = new Map<string, Baja>()
  for (const r of rows) {
    const id = String(r['CARGO'] ?? '').trim()
    const d = parseFechaExcel(r['CARGO_HASTA'])
    if (!id || !d) continue
    // Fecha que habría guardado el parseo m/d: solo difiere cuando día<=12 y día!=mes
    const dia = d.getUTCDate(), mes = d.getUTCMonth() + 1
    const mal = dia <= 12 && dia !== mes ? ymd(new Date(Date.UTC(d.getUTCFullYear(), dia - 1, mes))) : null
    porId.set(id, { id, hasta: ymd(d), mal })
  }
  return [...porId.values()]
}

const prisma = new PrismaClient()

async function main() {
  const bajas = leerBajas(archivo!)
  console.log(`[${apply ? 'APPLY' : 'DRY-RUN'}] ${basename(archivo!)}: ${bajas.length} bajas con CARGO_HASTA válido`)

  let sesionId = sesionArg
  if (!sesionId) {
    const a = await prisma.dimCargaArchivo.findMany({
      where: { filename: { startsWith: basename(archivo!).replace(/\.[^.]+$/, ''), mode: 'insensitive' } },
      select: { sesionId: true }, orderBy: { createdAt: 'desc' },
    })
    sesionId = a[0]?.sesionId
  }
  console.log(`Sesión del snapshot: ${sesionId ?? '(no encontrada, se omite el snapshot)'}`)

  const diag: Record<string, number> = {}
  const resultados: Record<string, number> = { puestos: 0, actividadAbiertas: 0, actividadInvertidas: 0, actividadExacta: 0, snapshot: 0 }

  const correr = async (tx: Prisma.TransactionClient) => {
    for (let i = 0; i < bajas.length; i += LOTE) {
      const lote = bajas.slice(i, i + LOTE)
      const vals = Prisma.join(lote.map((b) => Prisma.sql`(${b.id}::text, ${b.hasta}::date, ${b.mal}::date)`))
      const v = Prisma.sql`(VALUES ${vals}) AS v(id_sial_rol, hasta, mal)`
      const objetivo = Prisma.sql`(
          SELECT DISTINCT ON (h.id_sial_rol) h.id, v.hasta
          FROM dim_actividad_hechos h JOIN ${v} ON h.id_sial_rol = v.id_sial_rol
          WHERE h.fecha_desde <= v.hasta
          ORDER BY h.id_sial_rol, h.fecha_desde DESC, h.id DESC
        ) AS t`

      if (apply) {
        resultados.puestos! += await tx.$executeRaw`
          UPDATE dim_puestos p SET puesto_hasta = v.hasta FROM ${v}
          WHERE p.id_sial_rol = v.id_sial_rol AND p.puesto_hasta IS DISTINCT FROM v.hasta`
        resultados.actividadAbiertas! += await tx.$executeRaw`
          UPDATE dim_actividad_hechos a SET fecha_hasta = v.hasta FROM ${v}
          WHERE a.id_sial_rol = v.id_sial_rol AND a.fecha_hasta IS NULL AND a.fecha_desde <= v.hasta`
        resultados.actividadInvertidas! += await tx.$executeRaw`
          UPDATE dim_actividad_hechos a SET fecha_hasta = v.hasta FROM ${v}
          WHERE a.id_sial_rol = v.id_sial_rol AND v.mal IS NOT NULL AND a.fecha_hasta = v.mal AND a.fecha_desde <= v.hasta`
        resultados.actividadExacta! += await tx.$executeRaw`
          UPDATE dim_actividad_hechos a SET fecha_hasta = t.hasta FROM ${objetivo}
          WHERE a.id = t.id AND a.fecha_hasta IS NOT NULL AND a.fecha_hasta IS DISTINCT FROM t.hasta`
        if (sesionId) {
          resultados.snapshot! += await tx.$executeRaw`
            UPDATE dim_carga_padron_snapshot s SET cargo_hasta = v.hasta FROM ${v}
            WHERE s.sesion_id = ${sesionId}::uuid AND s.id_sial_rol = v.id_sial_rol AND s.cargo_hasta IS DISTINCT FROM v.hasta`
        }
      } else {
        const n = async (q: Prisma.Sql) => Number((await tx.$queryRaw<{ n: bigint }[]>(q))[0]!.n)
        resultados.puestos! += await n(Prisma.sql`SELECT count(*) AS n FROM dim_puestos p, ${v}
          WHERE p.id_sial_rol = v.id_sial_rol AND p.puesto_hasta IS DISTINCT FROM v.hasta`)
        resultados.actividadAbiertas! += await n(Prisma.sql`SELECT count(*) AS n FROM dim_actividad_hechos a, ${v}
          WHERE a.id_sial_rol = v.id_sial_rol AND a.fecha_hasta IS NULL AND a.fecha_desde <= v.hasta`)
        resultados.actividadInvertidas! += await n(Prisma.sql`SELECT count(*) AS n FROM dim_actividad_hechos a, ${v}
          WHERE a.id_sial_rol = v.id_sial_rol AND v.mal IS NOT NULL AND a.fecha_hasta = v.mal AND a.fecha_desde <= v.hasta`)
        // Diagnóstico (solo dry-run): estado de la actividad de cada baja del lote.
        const d = (await tx.$queryRaw<Record<string, bigint>[]>(Prisma.sql`
          SELECT
            count(*) FILTER (WHERE x.n_act = 0)                                  AS sin_actividad,
            count(*) FILTER (WHERE x.n_act > 0 AND x.n_antes = 0)                AS solo_posteriores,
            count(*) FILTER (WHERE x.ult_hasta = x.hasta)                        AS ya_exacta,
            count(*) FILTER (WHERE x.n_antes > 0 AND x.ult_hasta IS NULL)        AS ultima_abierta,
            count(*) FILTER (WHERE x.n_antes > 0 AND x.ult_hasta IS DISTINCT FROM x.hasta AND x.ult_hasta IS NOT NULL) AS distinta
          FROM (
            SELECT v.id_sial_rol, v.hasta,
                   count(h.id) AS n_act,
                   count(h.id) FILTER (WHERE h.fecha_desde <= v.hasta) AS n_antes,
                   (array_agg(h.fecha_hasta ORDER BY h.fecha_desde DESC) FILTER (WHERE h.fecha_desde <= v.hasta))[1] AS ult_hasta
            FROM ${v} LEFT JOIN dim_actividad_hechos h ON h.id_sial_rol = v.id_sial_rol
            GROUP BY v.id_sial_rol, v.hasta
          ) x`))[0]!
        for (const [k, val] of Object.entries(d)) diag[k] = (diag[k] ?? 0) + Number(val)
        // En dry-run incluye las invertidas del paso 3 (en --apply ya quedan corregidas antes).
        resultados.actividadExacta! += await n(Prisma.sql`SELECT count(*) AS n FROM dim_actividad_hechos a, ${objetivo}
          WHERE a.id = t.id AND a.fecha_hasta IS NOT NULL AND a.fecha_hasta IS DISTINCT FROM t.hasta`)
        if (sesionId) {
          resultados.snapshot! += await n(Prisma.sql`SELECT count(*) AS n FROM dim_carga_padron_snapshot s, ${v}
            WHERE s.sesion_id = ${sesionId}::uuid AND s.id_sial_rol = v.id_sial_rol AND s.cargo_hasta IS DISTINCT FROM v.hasta`)
        }
      }
    }
  }

  if (apply) await prisma.$transaction(correr, { timeout: 600_000, maxWait: 30_000 })
  else await correr(prisma as unknown as Prisma.TransactionClient)

  const verbo = apply ? 'actualizadas' : 'a actualizar'
  console.log(`dim_puestos.puesto_hasta ${verbo}: ${resultados.puestos}`)
  console.log(`dim_actividad_hechos abiertas ${apply ? 'cerradas' : 'a cerrar'}: ${resultados.actividadAbiertas}`)
  console.log(`dim_actividad_hechos con fecha invertida ${verbo}: ${resultados.actividadInvertidas}`)
  console.log(`dim_actividad_hechos cerradas con fecha exacta ${verbo}: ${resultados.actividadExacta}`)
  console.log(`dim_carga_padron_snapshot.cargo_hasta ${verbo}: ${resultados.snapshot}`)
  if (!apply) console.log('Diagnóstico de actividades por baja:', diag)
  if (!apply) console.log('Dry-run: no se escribió nada. Repetir con --apply para aplicar.')
}

main().catch((e) => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
