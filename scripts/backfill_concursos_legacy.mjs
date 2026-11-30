// backfill_concursos_legacy.mjs
// Para cada dim_concurso con cargo_id_sistema:
//   1. Crea concurso (padre) + concurso_cph o concurso_ceetps (hijo)
//   2. Para alta_por_baja: crea baja y la vincula
//   3. Actualiza dim_concurso.concurso_legacy_id y dim_concurso_cph/ceetps.concurso_*_legacy_id
//
// Idempotente: saltea los que ya tienen concurso_legacy_id
// Uso: DATABASE_URL='...' node scripts/backfill_concursos_legacy.mjs [--dry-run]

import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DRY_RUN = process.argv.includes('--dry-run')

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
  throw new Error('PrismaClient no encontrado')
}

async function main() {
  const dbUrl = process.env.DATABASE_URL
  if (!dbUrl) throw new Error('DATABASE_URL no definida')

  const PrismaClient = await loadPrisma()
  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } })

  const rows = await prisma.$queryRaw`
    SELECT DISTINCT ON (dc.id)
      dc.id::text            AS dim_id,
      dc.tipo::text,
      dc.motivo_origen,
      dc.codigo_cargo,
      dc.estado              AS dim_estado,
      dc.observaciones,
      dca.cargo_id_sistema::text,
      c.hospital_id::text,
      c.escalafon_id::text,
      dcp.id::text           AS dim_cph_id,
      dcp.ee_baja,
      dcp.fecha_baja,
      dcp.ee_concurso,
      dcp.sub_estado,
      dcp.if_autorizacion,
      dcp.fecha_autorizacion,
      dcp.tipo_gestion       AS cph_tipo_gestion,
      dce.id::text           AS dim_ceetps_id,
      dce.ee_baja            AS ceetps_ee_baja,
      dce.fecha_baja         AS ceetps_fecha_baja,
      dce.expediente_concurso,
      dce.if_autorizacion    AS ceetps_if_autorizacion,
      dce.fecha_autorizacion AS ceetps_fecha_autorizacion,
      dce.tipo_gestion       AS ceetps_tipo_gestion,
      dce.sub_estado         AS ceetps_sub_estado
    FROM dim_concurso dc
    JOIN dim_cargos dca ON dca.codigo_cargo = dc.codigo_cargo
    JOIN cargos c ON c.id = dca.cargo_id_sistema
    LEFT JOIN dim_concurso_cph dcp ON dcp.concurso_id = dc.id
    LEFT JOIN dim_concurso_ceetps dce ON dce.concurso_id = dc.id
    WHERE dc.concurso_legacy_id IS NULL
      AND dca.cargo_id_sistema IS NOT NULL
    ORDER BY dc.id, dc.created_at`

  console.log(`${rows.length} dim_concursos a procesar`)
  if (DRY_RUN) { console.log('DRY RUN'); await prisma.$disconnect(); return }

  const stats = { ok: 0, conBaja: 0, errores: 0 }
  const errores = []
  const FECHA_DEFAULT = new Date('2026-01-01')

  for (const row of rows) {
    try {
      const esBaja   = row.motivo_origen === 'alta_por_baja'
      const eeBaja   = row.ee_baja ?? row.ceetps_ee_baja ?? null
      const fechaBaja = row.fecha_baja ?? row.ceetps_fecha_baja ?? null
      const fechaVacante = fechaBaja ?? FECHA_DEFAULT

      // 1. Baja (solo alta_por_baja)
      let bajaId = null
      if (esBaja) {
        const r = await prisma.$queryRaw`
          INSERT INTO bajas
            (id, cargo_id, hospital_id, fecha_baja, ee_baja, genera_concurso, estado, created_at, updated_at)
          VALUES (
            gen_random_uuid(),
            ${row.cargo_id_sistema}::uuid,
            ${row.hospital_id}::uuid,
            ${fechaVacante}::date,
            ${eeBaja},
            true,
            'confirmada'::\"EstadoBaja\",
            now(), now()
          )
          RETURNING id::text`
        bajaId = r[0].id
        stats.conBaja++
      }

      // 2. Concurso padre
      const motivoConcurso = esBaja ? 'alta_por_baja' : 'nuevo_cargo'
      let concursoInsSQL
      if (bajaId) {
        concursoInsSQL = await prisma.$queryRaw`
          INSERT INTO concursos
            (id, cargo_id, hospital_id, baja_id, origen, fecha_vacante, motivo_concurso, tipo_concurso, created_at)
          VALUES (
            gen_random_uuid(),
            ${row.cargo_id_sistema}::uuid,
            ${row.hospital_id}::uuid,
            ${bajaId}::uuid,
            'dim_backfill',
            ${fechaVacante}::date,
            ${motivoConcurso}::"MotivoConcurso",
            ${row.tipo}::"TipoConcurso",
            now()
          )
          RETURNING id::text`
      } else {
        concursoInsSQL = await prisma.$queryRaw`
          INSERT INTO concursos
            (id, cargo_id, hospital_id, origen, fecha_vacante, motivo_concurso, tipo_concurso, created_at)
          VALUES (
            gen_random_uuid(),
            ${row.cargo_id_sistema}::uuid,
            ${row.hospital_id}::uuid,
            'dim_backfill',
            ${fechaVacante}::date,
            ${motivoConcurso}::"MotivoConcurso",
            ${row.tipo}::"TipoConcurso",
            now()
          )
          RETURNING id::text`
      }
      const concursoId = concursoInsSQL[0].id

      // 3. Hijo CPH o CEETPS
      let hijoId = null
      if (row.tipo === 'cph') {
        const estadoCph = row.dim_estado === 'finalizado' ? 'finalizado'
          : row.dim_estado === 'activo' ? 'activo'
          : 'no_iniciado'
        const r = await prisma.$queryRaw`
          INSERT INTO concursos_cph (
            id, concurso_id, cargo_id, hospital_id, estado,
            ee_baja, fecha_baja, ee_concurso, sub_estado,
            if_autorizacion, fecha_autorizacion, tipo_gestion,
            created_at, updated_at
          ) VALUES (
            gen_random_uuid(),
            ${concursoId}::uuid,
            ${row.cargo_id_sistema}::uuid,
            ${row.hospital_id}::uuid,
            ${estadoCph}::"EstadoConcursoCph",
            ${row.ee_baja},
            ${row.fecha_baja},
            ${row.ee_concurso},
            ${row.sub_estado},
            ${row.if_autorizacion},
            ${row.fecha_autorizacion},
            ${row.cph_tipo_gestion},
            now(), now()
          )
          RETURNING id::text`
        hijoId = r[0].id
        if (row.dim_cph_id) {
          await prisma.$executeRaw`
            UPDATE dim_concurso_cph SET concurso_cph_legacy_id = ${hijoId}::uuid
            WHERE id = ${row.dim_cph_id}::uuid`
        }
      } else {
        const estadoCeetps = row.dim_estado === 'finalizado' ? 'finalizado'
          : row.dim_estado === 'activo' ? 'en_proceso'
          : 'sin_autorizar'
        const r = await prisma.$queryRaw`
          INSERT INTO concursos_ceetps (
            id, concurso_id, cargo_id, hospital_id, escalafon_id, estado,
            expediente_concurso, if_autorizacion, fecha_autorizacion,
            tipo_gestion, sub_estado,
            created_at, updated_at
          ) VALUES (
            gen_random_uuid(),
            ${concursoId}::uuid,
            ${row.cargo_id_sistema}::uuid,
            ${row.hospital_id}::uuid,
            ${row.escalafon_id}::uuid,
            ${estadoCeetps}::"EstadoConcursoCeetps",
            ${row.expediente_concurso},
            ${row.ceetps_if_autorizacion},
            ${row.ceetps_fecha_autorizacion},
            ${row.ceetps_tipo_gestion},
            ${row.ceetps_sub_estado},
            now(), now()
          )
          RETURNING id::text`
        hijoId = r[0].id
        if (row.dim_ceetps_id) {
          await prisma.$executeRaw`
            UPDATE dim_concurso_ceetps SET concurso_ceetps_legacy_id = ${hijoId}::uuid
            WHERE id = ${row.dim_ceetps_id}::uuid`
        }
      }

      // 4. Vincular dim_concurso → legacy
      await prisma.$executeRaw`
        UPDATE dim_concurso SET concurso_legacy_id = ${concursoId}::uuid
        WHERE id = ${row.dim_id}::uuid`

      stats.ok++
    } catch (e) {
      stats.errores++
      errores.push({ dim_id: row.dim_id, codigo_cargo: row.codigo_cargo, error: e.message?.slice(0, 200) })
    }
  }

  await prisma.$disconnect()

  console.log('\n========== RESUMEN ==========')
  console.log(`Procesados : ${stats.ok}`)
  console.log(`Con baja   : ${stats.conBaja}`)
  console.log(`Errores    : ${stats.errores}`)
  console.log('=============================')
  if (errores.length) {
    console.log('\nPrimeros 20 errores:')
    errores.slice(0, 20).forEach(e => console.log(' ', JSON.stringify(e)))
  }
}

main().catch(err => { console.error('ERROR:', err.message); process.exit(1) })
