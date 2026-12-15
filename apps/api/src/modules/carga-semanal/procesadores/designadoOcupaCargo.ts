// El designado de un concurso pasa a ocupar el cargo del concurso cuando aparece en el padrón (Jorge y Agustín,
// 14/12/2026). Se asigna solo si:
//  - el concurso no está suspendido y tiene designado (persona designada o CUIL de referencia, CPH y CEETPS);
//  - el cargo del concurso no tiene ocupante;
//  - la persona tiene UNA actividad abierta sin código de cargo, del mismo efector y carrera que el cargo, y que
//    empezó después de creado el concurso (el campo "designado" a veces trae a la persona de la baja: con la
//    actividad nueva se evita asignarle el cargo a ella).
// Al asignar: la actividad toma el código, el cargo queda Vigente / Ocupado, el concurso se finaliza (si el designado
// está en el padrón, el concurso terminó) y la incidencia de puesto nuevo de ese rol se resuelve. Lo que no cumple
// queda como estaba: el puesto sigue en Incidencias → Puestos sin cargo.
import { Prisma } from '@prisma/client'
import { prisma } from '../../../shared/prisma.js'

type Db = Pick<typeof prisma, '$queryRaw' | '$executeRaw'>

export interface AsignacionDesignado { concursoId: string; codigoCargo: string; actividadId: number; idSialRol: string }

/** Concursos cuyo designado ya está en el padrón en una actividad que cumple la regla. */
export async function planificarDesignadosOcupanCargo(db: Db = prisma): Promise<AsignacionDesignado[]> {
  const filas = await db.$queryRaw<{ concurso_id: string; codigo_cargo: string; actividad_id: number; id_sial_rol: string }[]>(Prisma.sql`
    WITH d AS (
      SELECT c.id, c.codigo_cargo, c.created_at::date AS desde, g.efector, ltrim(g.codigo_registro, '0') AS cr,
             COALESCE(pc.cuil, h.designado_ref_cuil, pk.cuil, k.designado_ref_cuil) AS cuil
      FROM dim_concurso c
      JOIN dim_cargos g ON g.codigo_cargo = c.codigo_cargo
      LEFT JOIN dim_concurso_cph h ON h.concurso_id = c.id
      LEFT JOIN personas pc ON pc.id = h.persona_designada_id
      LEFT JOIN dim_concurso_ceetps k ON k.concurso_id = c.id
      LEFT JOIN personas pk ON pk.id = k.persona_designada_id
      WHERE c.estado::text <> 'suspendido'
        AND COALESCE(pc.cuil, h.designado_ref_cuil, pk.cuil, k.designado_ref_cuil) IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = c.codigo_cargo AND o.fecha_hasta IS NULL)
    ), cand AS (
      SELECT d.id AS concurso_id, d.codigo_cargo, a.id AS actividad_id, a.id_sial_rol,
             count(*) OVER (PARTITION BY d.id) AS n_por_concurso,
             count(*) OVER (PARTITION BY a.id) AS n_por_actividad
      FROM d
      JOIN dim_actividad_hechos a ON a.cuil = d.cuil AND a.fecha_hasta IS NULL AND a.codigo_cargo IS NULL AND a.fecha_desde >= d.desde
      JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol AND p.efector = d.efector AND ltrim(p.codigo_registro, '0') = d.cr
    )
    SELECT concurso_id::text, codigo_cargo, actividad_id, id_sial_rol FROM cand
    WHERE n_por_concurso = 1 AND n_por_actividad = 1`)
  // Un cargo, un designado: si dos concursos apuntan al mismo cargo, no se asigna ninguno.
  const porCargo = new Map<string, number>()
  for (const f of filas) porCargo.set(f.codigo_cargo, (porCargo.get(f.codigo_cargo) ?? 0) + 1)
  return filas
    .filter((f) => porCargo.get(f.codigo_cargo) === 1)
    .map((f) => ({ concursoId: f.concurso_id, codigoCargo: f.codigo_cargo, actividadId: Number(f.actividad_id), idSialRol: f.id_sial_rol }))
}

/** Aplica el plan. Devuelve la cantidad de cargos asignados. */
export async function aplicarDesignadosOcupanCargo(plan: AsignacionDesignado[], db: Db = prisma): Promise<number> {
  let n = 0
  for (const a of plan) {
    const r = await db.$executeRaw(Prisma.sql`
      UPDATE dim_actividad_hechos SET codigo_cargo = ${a.codigoCargo}
      WHERE id = ${a.actividadId} AND fecha_hasta IS NULL AND codigo_cargo IS NULL
        AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos o WHERE o.codigo_cargo = ${a.codigoCargo} AND o.fecha_hasta IS NULL)`)
    if (!r) continue
    n++
    await db.$executeRaw(Prisma.sql`UPDATE dim_cargos SET estado = 'Vigente', sub_estado = 'Ocupado' WHERE codigo_cargo = ${a.codigoCargo}`)
    await db.$executeRaw(Prisma.sql`
      UPDATE dim_concurso SET estado = 'finalizado', updated_at = now(),
        observaciones = concat_ws(E'\n', NULLIF(observaciones, ''), ${`Finalizado: el designado (${a.idSialRol}) ya ocupa el cargo en el padrón`})
      WHERE id = ${a.concursoId}::uuid AND estado::text <> 'finalizado'`)
    // CEETPS: mismo sub-estado que deja la designación manual; en CPH no hay fila en esta tabla y no cambia nada.
    await db.$executeRaw(Prisma.sql`UPDATE dim_concurso_ceetps SET sub_estado = 'i-designado', updated_at = now() WHERE concurso_id = ${a.concursoId}::uuid`)
    await db.$executeRaw(Prisma.sql`
      UPDATE dim_incidencias SET estado = 'resuelta', codigo_cargo = ${a.codigoCargo},
        resolucion = ${`El designado del concurso ocupa el cargo ${a.codigoCargo}`}, updated_at = now()
      WHERE id_sial_rol = ${a.idSialRol} AND tipo = 'puesto_nuevo_gestionable' AND estado = 'pendiente'`)
  }
  return n
}
