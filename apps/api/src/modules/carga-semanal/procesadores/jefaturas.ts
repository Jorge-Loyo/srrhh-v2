// Jefaturas de Enfermería (ENF-J), Técnicos (TEC-J) y Anexo II (SGAII-J) (Jorge, 14/12/2026). No se concursan: se
// asignan por código de repartición, y todo jefe tiene adentro su cargo base (ENF / TEC / SGAII).
//  - Quién es jefe lo dice el padrón: el puesto de la persona (su puesto base) trae JCAT con valor y la repartición
//    que conduce en COD_REP.
//  - Toma la jefatura: la actividad del puesto pasa de su cargo base a la jefatura vacante de esa repartición, y el
//    base queda vinculado (dim_ceetps_jefatura_base) Vigente / Ocupado.
//  - Deja la jefatura sin irse (JCAT vacío): la actividad vuelve al cargo base y la jefatura queda Vacante.
//  - Baja (la jefatura se queda sin ocupante): la jefatura queda Vacante esperando al próximo jefe de la repartición;
//    el base se desvincula, pasa a En validación / Vacante y entra a Bajas sin concurso para concursarlo.
import { Prisma } from '@prisma/client'
import { prisma } from '../../../shared/prisma.js'
import { DESDE_INCIDENCIAS_BAJA } from './bajasNuevas.js'

type Db = Pick<typeof prisma, '$queryRaw' | '$executeRaw'>

const BASE_RE = '^(ENF|TEC|SGAII)-[0-9]+$'
const JEFATURA_RE = '^(ENF|TEC|SGAII)-J-[0-9]+$'
const CON_JCAT = Prisma.sql`NULLIF(NULLIF(trim(p.jcat), ''), '0') IS NOT NULL`

export interface TomaJefatura { actividadId: number; idSialRol: string; codigoBase: string; codigoJefatura: string }
export interface DejaJefatura { actividadId: number; codigoJefatura: string; codigoBase: string }

/** Puestos con JCAT cuya actividad está en el cargo base y la repartición tiene la jefatura libre (una sola). */
export async function planificarTomasDeJefatura(db: Db = prisma): Promise<TomaJefatura[]> {
  const filas = await db.$queryRaw<{ actividad_id: number; id_sial_rol: string; codigo_base: string; codigo_jefatura: string }[]>(Prisma.sql`
    WITH jef AS (
      -- Repartición de cada jefatura: la asignada (dim_cargos_reparticion) o la de su última actividad.
      SELECT c.codigo_cargo, COALESCE(r.codigo_reparticion, u.cod_rep) AS cod_rep
      FROM dim_cargos c
      LEFT JOIN dim_cargos_reparticion r ON r.codigo_cargo = c.codigo_cargo
      LEFT JOIN LATERAL (
        SELECT p.cod_rep FROM dim_actividad_hechos a JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
        WHERE a.codigo_cargo = c.codigo_cargo AND p.cod_rep IS NOT NULL
        ORDER BY a.fecha_hasta DESC NULLS FIRST, a.fecha_desde DESC, a.id DESC LIMIT 1
      ) u ON true
      WHERE c.codigo_cargo ~ ${JEFATURA_RE} AND COALESCE(r.codigo_reparticion, u.cod_rep) IS NOT NULL
    ), libres AS (
      SELECT j.* FROM jef j JOIN dim_cargos c ON c.codigo_cargo = j.codigo_cargo
      WHERE c.estado IS DISTINCT FROM 'No vigente'
        AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = j.codigo_cargo AND o.fecha_hasta IS NULL)
    ), cand AS (
      SELECT a.id AS actividad_id, a.id_sial_rol, a.codigo_cargo AS codigo_base, l.codigo_cargo AS codigo_jefatura,
             count(*) OVER (PARTITION BY a.id) AS n_act, count(*) OVER (PARTITION BY l.codigo_cargo) AS n_jef
      FROM dim_actividad_hechos a
      JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
      JOIN libres l ON l.cod_rep = p.cod_rep AND split_part(l.codigo_cargo, '-', 1) = split_part(a.codigo_cargo, '-', 1)
      WHERE a.fecha_hasta IS NULL AND a.codigo_cargo ~ ${BASE_RE} AND ${CON_JCAT}
        AND NOT EXISTS (SELECT 1 FROM dim_ceetps_jefatura_base v WHERE v.codigo_base = a.codigo_cargo)
    )
    SELECT actividad_id, id_sial_rol, codigo_base, codigo_jefatura FROM cand WHERE n_act = 1 AND n_jef = 1`)
  return filas.map((f) => ({ actividadId: Number(f.actividad_id), idSialRol: f.id_sial_rol, codigoBase: f.codigo_base, codigoJefatura: f.codigo_jefatura }))
}

/** Puestos con JCAT cuya actividad está en un base ya vinculado a una jefatura libre: pasa a esa jefatura. */
export async function planificarTomasPorVinculo(db: Db = prisma): Promise<TomaJefatura[]> {
  const filas = await db.$queryRaw<{ actividad_id: number; id_sial_rol: string; codigo_base: string; codigo_jefatura: string }[]>(Prisma.sql`
    SELECT a.id AS actividad_id, a.id_sial_rol, a.codigo_cargo AS codigo_base, v.codigo_jefatura
    FROM dim_actividad_hechos a
    JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
    JOIN dim_ceetps_jefatura_base v ON v.codigo_base = a.codigo_cargo
    WHERE a.fecha_hasta IS NULL AND a.codigo_cargo ~ ${BASE_RE} AND ${CON_JCAT}
      AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = v.codigo_jefatura AND o.fecha_hasta IS NULL)`)
  return filas.map((f) => ({ actividadId: Number(f.actividad_id), idSialRol: f.id_sial_rol, codigoBase: f.codigo_base, codigoJefatura: f.codigo_jefatura }))
}

export interface CargoACrear { actividadId: number; idSialRol: string; codigoOrigen: string; familia: string }

/** Jefe (JCAT) en su base sin vínculo y sin ninguna jefatura de su familia en esa repartición: se le crea la jefatura. */
export async function planificarJefaturasACrear(db: Db = prisma): Promise<CargoACrear[]> {
  const filas = await db.$queryRaw<{ actividad_id: number; id_sial_rol: string; codigo_origen: string }[]>(Prisma.sql`
    WITH jef AS (
      SELECT DISTINCT a.codigo_cargo, p.cod_rep
      FROM dim_actividad_hechos a JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
      JOIN dim_cargos c ON c.codigo_cargo = a.codigo_cargo
      WHERE a.codigo_cargo ~ ${JEFATURA_RE} AND p.cod_rep IS NOT NULL AND c.estado IS DISTINCT FROM 'No vigente'
      UNION
      SELECT r.codigo_cargo, r.codigo_reparticion FROM dim_cargos_reparticion r
      JOIN dim_cargos c ON c.codigo_cargo = r.codigo_cargo
      WHERE r.codigo_cargo ~ ${JEFATURA_RE} AND c.estado IS DISTINCT FROM 'No vigente'
    )
    SELECT a.id AS actividad_id, a.id_sial_rol, a.codigo_cargo AS codigo_origen
    FROM dim_actividad_hechos a
    JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
    WHERE a.fecha_hasta IS NULL AND a.codigo_cargo ~ ${BASE_RE} AND ${CON_JCAT} AND p.cod_rep IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM dim_ceetps_jefatura_base v WHERE v.codigo_base = a.codigo_cargo)
      AND NOT EXISTS (SELECT 1 FROM jef j WHERE j.cod_rep = p.cod_rep AND split_part(j.codigo_cargo, '-', 1) = split_part(a.codigo_cargo, '-', 1))`)
  return filas.filter((f) => typeof f.codigo_origen === 'string')
    .map((f) => ({ actividadId: Number(f.actividad_id), idSialRol: f.id_sial_rol, codigoOrigen: f.codigo_origen, familia: f.codigo_origen.split('-')[0]! }))
}

/** Jefatura ocupada sin cargo base vinculado: se le crea el base con el puesto que trae el padrón. */
export async function planificarBasesACrear(db: Db = prisma): Promise<CargoACrear[]> {
  const filas = await db.$queryRaw<{ actividad_id: number; id_sial_rol: string; codigo_origen: string }[]>(Prisma.sql`
    SELECT a.id AS actividad_id, a.id_sial_rol, a.codigo_cargo AS codigo_origen
    FROM dim_actividad_hechos a
    WHERE a.fecha_hasta IS NULL AND a.codigo_cargo ~ ${JEFATURA_RE}
      AND NOT EXISTS (SELECT 1 FROM dim_ceetps_jefatura_base v WHERE v.codigo_jefatura = a.codigo_cargo)`)
  return filas.filter((f) => typeof f.codigo_origen === 'string')
    .map((f) => ({ actividadId: Number(f.actividad_id), idSialRol: f.id_sial_rol, codigoOrigen: f.codigo_origen, familia: f.codigo_origen.split('-')[0]! }))
}

async function siguienteCodigo(prefijo: string, db: Db): Promise<string> {
  const r = await db.$queryRaw<{ max: number | null }[]>(Prisma.sql`
    SELECT MAX(CAST(SUBSTRING(codigo_cargo FROM '([0-9]{5})$') AS INTEGER)) AS max
    FROM dim_cargos WHERE codigo_cargo ~ ${'^' + prefijo.replace(/-/g, '\\-') + '-[0-9]{5}$'}`)
  return `${prefijo}-${String(Number(r[0]?.max ?? 0) + 1).padStart(5, '0')}`
}

/** Crea la jefatura (copia carrera, puesto, efector y modalidad del base) y le pasa la actividad. */
export async function aplicarJefaturasACrear(plan: CargoACrear[], db: Db = prisma): Promise<string[]> {
  const creadas: string[] = []
  for (const c of plan) {
    const codigo = await siguienteCodigo(`${c.familia}-J`, db)
    await db.$executeRaw(Prisma.sql`
      INSERT INTO dim_cargos (codigo_cargo, codigo_registro, literal_puesto, efector, modalidad, estado, sub_estado, tipo_cargo_id, especialidad_id)
      SELECT ${codigo}, codigo_registro, literal_puesto, efector, modalidad, 'Vigente', 'Ocupado', tipo_cargo_id, especialidad_id
      FROM dim_cargos WHERE codigo_cargo = ${c.codigoOrigen}`)
    if (await aplicarTomasDeJefatura([{ actividadId: c.actividadId, idSialRol: c.idSialRol, codigoBase: c.codigoOrigen, codigoJefatura: codigo }], db)) creadas.push(codigo)
  }
  return creadas
}

/** Crea el cargo base de una jefatura (puesto del padrón si está en el catálogo de la carrera) y lo vincula. */
export async function aplicarBasesACrear(plan: CargoACrear[], db: Db = prisma): Promise<string[]> {
  const creados: string[] = []
  for (const c of plan) {
    const codigo = await siguienteCodigo(c.familia, db)
    await db.$executeRaw(Prisma.sql`
      INSERT INTO dim_cargos (codigo_cargo, codigo_registro, literal_puesto, efector, modalidad, estado, sub_estado, tipo_cargo_id, especialidad_id)
      SELECT ${codigo}, j.codigo_registro, COALESCE(t.nombre, j.literal_puesto), j.efector, j.modalidad, 'Vigente', 'Ocupado',
             COALESCE(t.id, j.tipo_cargo_id), CASE WHEN t.id IS NULL OR t.id = j.tipo_cargo_id THEN j.especialidad_id END
      FROM dim_cargos j
      LEFT JOIN dim_puestos p ON p.id_sial_rol = ${c.idSialRol}
      LEFT JOIN dim_tipos_cargos t ON ltrim(t.codigo_registro, '0') = ltrim(j.codigo_registro, '0') AND lower(unaccent(t.nombre)) = lower(unaccent(p.literal_puesto))
      WHERE j.codigo_cargo = ${c.codigoOrigen}`)
    await db.$executeRaw(Prisma.sql`DELETE FROM dim_ceetps_jefatura_base WHERE codigo_jefatura = ${c.codigoOrigen}`)
    await db.$executeRaw(Prisma.sql`
      INSERT INTO dim_ceetps_jefatura_base (codigo_jefatura, codigo_base, id_sial_rol) VALUES (${c.codigoOrigen}, ${codigo}, ${c.idSialRol})`)
    await db.$executeRaw(Prisma.sql`UPDATE dim_actividad_hechos SET codigo_cargo_base = ${codigo} WHERE id = ${c.actividadId}`)
    creados.push(codigo)
  }
  return creados
}

/** Jefaturas ocupadas cuyo puesto ya no trae JCAT: la persona vuelve a su cargo base. */
export async function planificarDejasDeJefatura(db: Db = prisma): Promise<DejaJefatura[]> {
  const filas = await db.$queryRaw<{ actividad_id: number; codigo_jefatura: string; codigo_base: string }[]>(Prisma.sql`
    SELECT a.id AS actividad_id, a.codigo_cargo AS codigo_jefatura, v.codigo_base
    FROM dim_actividad_hechos a
    JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
    JOIN dim_ceetps_jefatura_base v ON v.codigo_jefatura = a.codigo_cargo
    WHERE a.fecha_hasta IS NULL AND a.codigo_cargo ~ ${JEFATURA_RE} AND NOT (${CON_JCAT})
      AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = v.codigo_base AND o.fecha_hasta IS NULL)`)
  return filas.map((f) => ({ actividadId: Number(f.actividad_id), codigoJefatura: f.codigo_jefatura, codigoBase: f.codigo_base }))
}

export async function aplicarTomasDeJefatura(plan: TomaJefatura[], db: Db = prisma): Promise<number> {
  let n = 0
  for (const t of plan) {
    const r = await db.$executeRaw(Prisma.sql`
      UPDATE dim_actividad_hechos SET codigo_cargo = ${t.codigoJefatura}, codigo_cargo_base = ${t.codigoBase}
      WHERE id = ${t.actividadId} AND fecha_hasta IS NULL AND codigo_cargo = ${t.codigoBase}
        AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = ${t.codigoJefatura} AND o.fecha_hasta IS NULL)`)
    if (!r) continue
    n++
    await db.$executeRaw(Prisma.sql`DELETE FROM dim_ceetps_jefatura_base WHERE codigo_jefatura = ${t.codigoJefatura} OR codigo_base = ${t.codigoBase}`)
    await db.$executeRaw(Prisma.sql`
      INSERT INTO dim_ceetps_jefatura_base (codigo_jefatura, codigo_base, id_sial_rol) VALUES (${t.codigoJefatura}, ${t.codigoBase}, ${t.idSialRol})`)
    await db.$executeRaw(Prisma.sql`
      UPDATE dim_cargos SET estado = 'Vigente', sub_estado = 'Ocupado' WHERE codigo_cargo IN (${t.codigoJefatura}, ${t.codigoBase})`)
  }
  return n
}

export async function aplicarDejasDeJefatura(plan: DejaJefatura[], db: Db = prisma): Promise<number> {
  let n = 0
  for (const d of plan) {
    const r = await db.$executeRaw(Prisma.sql`
      UPDATE dim_actividad_hechos SET codigo_cargo = ${d.codigoBase}, codigo_cargo_base = NULL
      WHERE id = ${d.actividadId} AND fecha_hasta IS NULL AND codigo_cargo = ${d.codigoJefatura}`)
    if (!r) continue
    n++
    await db.$executeRaw(Prisma.sql`DELETE FROM dim_ceetps_jefatura_base WHERE codigo_jefatura = ${d.codigoJefatura}`)
    await db.$executeRaw(Prisma.sql`UPDATE dim_cargos SET sub_estado = 'Vacante' WHERE codigo_cargo = ${d.codigoJefatura}`)
    await db.$executeRaw(Prisma.sql`UPDATE dim_cargos SET estado = 'Vigente', sub_estado = 'Ocupado' WHERE codigo_cargo = ${d.codigoBase}`)
  }
  return n
}

export interface BaseLiberada {
  codigoJefatura: string
  codigoBase: string
  idSialRol: string | null
  cuil: string | null
  efector: string | null
  codigoRegistro: string | null
  literalPuesto: string | null
  especialidad: string | null
  conBaja: boolean
  /** El base tiene su propia actividad abierta (la persona dejó de ser jefa): solo se desvincula. */
  baseOcupada: boolean
}

/** Jefaturas vinculadas que se quedaron sin ocupante: su cargo base se libera para concursarlo. */
export async function planificarBasesLiberadas(db: Db = prisma): Promise<BaseLiberada[]> {
  const filas = await db.$queryRaw<{
    codigo_jefatura: string; codigo_base: string; id_sial_rol: string | null; cuil: string | null; efector: string | null
    codigo_registro: string | null; literal_puesto: string | null; especialidad: string | null; con_baja: boolean; base_ocupada: boolean
  }[]>(Prisma.sql`
    SELECT v.codigo_jefatura, v.codigo_base, u.id_sial_rol, u.cuil, ef.sigla AS efector,
           COALESCE(b.codigo_registro, p.codigo_registro) AS codigo_registro,
           COALESCE(t.nombre, p.literal_puesto) AS literal_puesto, COALESCE(e.nombre, p.especialidad) AS especialidad,
           (p.puesto_hasta IS NOT NULL AND p.puesto_hasta >= ${DESDE_INCIDENCIAS_BAJA}::date) AS con_baja,
           EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = v.codigo_base AND o.fecha_hasta IS NULL) AS base_ocupada
    FROM dim_ceetps_jefatura_base v
    JOIN dim_cargos b ON b.codigo_cargo = v.codigo_base
    LEFT JOIN dim_tipos_cargos t ON t.id = b.tipo_cargo_id
    LEFT JOIN dim_especialidades e ON e.id = b.especialidad_id
    LEFT JOIN LATERAL (
      SELECT a.id_sial_rol, a.cuil FROM dim_actividad_hechos a WHERE a.codigo_cargo = v.codigo_jefatura
      ORDER BY a.fecha_hasta DESC NULLS FIRST, a.id DESC LIMIT 1
    ) u ON true
    LEFT JOIN dim_puestos p ON p.id_sial_rol = COALESCE(u.id_sial_rol, v.id_sial_rol)
    LEFT JOIN dim_efectores ef ON ef.sigla = COALESCE(b.efector, p.efector)
    WHERE NOT EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = v.codigo_jefatura AND o.fecha_hasta IS NULL)`)
  return filas.map((f) => ({
    codigoJefatura: f.codigo_jefatura, codigoBase: f.codigo_base, idSialRol: f.id_sial_rol, cuil: f.cuil, efector: f.efector,
    codigoRegistro: f.codigo_registro, literalPuesto: f.literal_puesto, especialidad: f.especialidad, conBaja: !!f.con_baja, baseOcupada: !!f.base_ocupada,
  }))
}

/**
 * Libera los bases: Vacante (En validación si no está No vigente), sin vínculo, y si la jefatura se fue por una baja,
 * una incidencia de Bajas sin concurso con el código del base (una por rol, como las demás bajas).
 */
export async function aplicarBasesLiberadas(plan: BaseLiberada[], sesionId: string, db: Db = prisma): Promise<number> {
  for (const b of plan) {
    // La última actividad de la jefatura guarda su base: la persona sigue mostrando los dos cargos después de la baja.
    await db.$executeRaw(Prisma.sql`
      UPDATE dim_actividad_hechos SET codigo_cargo_base = ${b.codigoBase}
      WHERE id = (SELECT id FROM dim_actividad_hechos WHERE codigo_cargo = ${b.codigoJefatura} ORDER BY fecha_hasta DESC NULLS FIRST, id DESC LIMIT 1)
        AND codigo_cargo_base IS NULL`)
    if (b.baseOcupada) {
      await db.$executeRaw(Prisma.sql`UPDATE dim_cargos SET sub_estado = 'Vacante' WHERE codigo_cargo = ${b.codigoJefatura} AND sub_estado = 'Ocupado'`)
      await db.$executeRaw(Prisma.sql`DELETE FROM dim_ceetps_jefatura_base WHERE codigo_jefatura = ${b.codigoJefatura}`)
      continue
    }
    await db.$executeRaw(Prisma.sql`
      UPDATE dim_cargos SET sub_estado = 'Vacante', estado = CASE WHEN estado = 'No vigente' THEN estado ELSE 'En validación' END
      WHERE codigo_cargo = ${b.codigoBase}`)
    await db.$executeRaw(Prisma.sql`UPDATE dim_cargos SET sub_estado = 'Vacante' WHERE codigo_cargo = ${b.codigoJefatura} AND sub_estado = 'Ocupado'`)
    await db.$executeRaw(Prisma.sql`DELETE FROM dim_ceetps_jefatura_base WHERE codigo_jefatura = ${b.codigoJefatura}`)
    if (!b.conBaja || !b.idSialRol || !b.efector || !b.codigoRegistro) continue
    const actualizadas = await db.$executeRaw(Prisma.sql`
      UPDATE dim_incidencias SET codigo_cargo = ${b.codigoBase}, updated_at = now()
      WHERE tipo = 'baja_gestionable' AND id_sial_rol = ${b.idSialRol} AND (codigo_cargo IS NULL OR codigo_cargo = ${b.codigoJefatura})`)
    const existe = await db.$queryRaw<{ n: number }[]>(Prisma.sql`
      SELECT count(*)::int AS n FROM dim_incidencias WHERE tipo = 'baja_gestionable' AND id_sial_rol = ${b.idSialRol}`)
    if (actualizadas || (existe[0]?.n ?? 0) > 0) continue
    await db.$executeRaw(Prisma.sql`
      INSERT INTO dim_incidencias (tipo, sesion_id, id_sial_rol, codigo_registro, efector, literal_puesto, especialidad, cuil, codigo_cargo, updated_at)
      VALUES ('baja_gestionable', ${sesionId}::uuid, ${b.idSialRol}, ${b.codigoRegistro}, ${b.efector}, ${b.literalPuesto ?? ''},
              ${b.especialidad}, ${b.cuil}, ${b.codigoBase}, now())`)
  }
  return plan.length
}

// Las bajas de jefaturas que se gestionan (Bajas sin concurso) son desde 2026.
const DESDE_JEFATURAS_CERRADAS = new Date('2026-01-01T00:00:00Z')

/**
 * Jefatura que quedó sin ocupante y cuyo jefe nunca tuvo base (sin vínculo ni historia): se le crea el base con el
 * puesto del padrón y se vincula, para que el paso de liberar lo deje Vacante y lo mande a Bajas sin concurso.
 */
export async function planificarBasesDeJefaturasCerradas(db: Db = prisma): Promise<CargoACrear[]> {
  const filas = await db.$queryRaw<{ actividad_id: number; id_sial_rol: string; codigo_origen: string }[]>(Prisma.sql`
    SELECT DISTINCT ON (a.codigo_cargo) a.id AS actividad_id, a.id_sial_rol, a.codigo_cargo AS codigo_origen
    FROM dim_actividad_hechos a
    WHERE a.codigo_cargo ~ ${JEFATURA_RE} AND a.fecha_hasta >= ${DESDE_JEFATURAS_CERRADAS}::date
      AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = a.codigo_cargo AND o.fecha_hasta IS NULL)
      AND NOT EXISTS (SELECT 1 FROM dim_ceetps_jefatura_base v WHERE v.codigo_jefatura = a.codigo_cargo)
      AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos h WHERE h.codigo_cargo = a.codigo_cargo AND h.codigo_cargo_base IS NOT NULL)
    ORDER BY a.codigo_cargo, a.fecha_hasta DESC, a.id DESC`)
  return filas.filter((f) => typeof f.codigo_origen === 'string')
    .map((f) => ({ actividadId: Number(f.actividad_id), idSialRol: f.id_sial_rol, codigoOrigen: f.codigo_origen, familia: f.codigo_origen.split('-')[0]! }))
}

/** Los pasos en orden (toma, crea, deja, libera). Devuelve las cantidades para el log de la carga. */
export async function alinearJefaturas(sesionId: string, db: Db = prisma) {
  const tomas = await aplicarTomasDeJefatura(await planificarTomasPorVinculo(db), db)
    + await aplicarTomasDeJefatura(await planificarTomasDeJefatura(db), db)
  const jefaturasCreadas = (await aplicarJefaturasACrear(await planificarJefaturasACrear(db), db)).length
  const basesCreadas = (await aplicarBasesACrear(await planificarBasesACrear(db), db)).length
    + (await aplicarBasesACrear(await planificarBasesDeJefaturasCerradas(db), db)).length
  const dejas = await aplicarDejasDeJefatura(await planificarDejasDeJefatura(db), db)
  const liberadas = await aplicarBasesLiberadas(await planificarBasesLiberadas(db), sesionId, db)
  return { tomas, jefaturasCreadas, basesCreadas, dejas, liberadas }
}
