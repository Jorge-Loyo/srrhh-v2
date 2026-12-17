// El padrón es ley también para el puesto (Jorge, 14/12/2026): en cada carga, el cargo de una actividad abierta toma
// el puesto (dim_tipos_cargos) que el padrón le da a su ocupante, si ese puesto existe en la misma carrera del cargo.
// La especialidad se elige, en orden: la del padrón si existe para el puesto nuevo, la actual si existe para el
// puesto nuevo, la única del puesto nuevo, o queda la actual. Los concursos del cargo todavía en etapa 1 siguen al
// cargo. Un puesto del padrón que no está en el catálogo de la carrera no cambia nada (queda para revisar).
// Jefaturas ENF-J / TEC-J / SGAII-J / EG-J: el puesto del padrón es el del cargo base, así que lo toma el base.
import { Prisma } from '@prisma/client'
import { prisma } from '../../../shared/prisma.js'

type Db = Pick<typeof prisma, '$queryRaw' | '$executeRaw'>

export interface CambioPuestoCargo {
  codigoCargo: string
  tipoCargoId: number
  puesto: string
  especialidadId: number | null
}

/** Cargos con ocupante vigente cuyo puesto difiere del que trae el padrón, o sin especialidad cuando el padrón la trae. */
export async function planificarPuestosDelPadron(db: Db = prisma): Promise<CambioPuestoCargo[]> {
  const filas = await db.$queryRaw<{ codigo_cargo: string; tipo_cargo_id: number; puesto: string; especialidad_id: number | null }[]>(Prisma.sql`
    WITH vig AS (
      -- En las jefaturas ENF-J / TEC-J / SGAII-J / EG-J el padrón trae el puesto BASE del jefe: lo toma su cargo
      -- base vinculado, no la jefatura.
      SELECT DISTINCT ON (COALESCE(jb.codigo_base, a.codigo_cargo)) COALESCE(jb.codigo_base, a.codigo_cargo) AS codigo_cargo,
             p.literal_puesto, p.especialidad AS esp_padron
      FROM dim_actividad_hechos a
      JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
      LEFT JOIN dim_ceetps_jefatura_base jb ON jb.codigo_jefatura = a.codigo_cargo
      WHERE a.fecha_hasta IS NULL AND a.codigo_cargo IS NOT NULL AND p.literal_puesto IS NOT NULL
        AND (jb.codigo_base IS NOT NULL OR a.codigo_cargo !~ '^(ENF|TEC|SGAII|EG)-J-')
      ORDER BY COALESCE(jb.codigo_base, a.codigo_cargo), a.fecha_desde DESC, a.id DESC
    )
    SELECT c.codigo_cargo, n.id AS tipo_cargo_id, n.nombre AS puesto,
      COALESCE(
        (SELECT x.id FROM dim_especialidades x WHERE x.tipo_cargo_id = n.id AND lower(unaccent(x.nombre)) = lower(unaccent(v.esp_padron))),
        (SELECT x.id FROM dim_especialidades x WHERE x.tipo_cargo_id = n.id AND lower(unaccent(x.nombre)) = lower(unaccent(e.nombre))),
        (SELECT min(x.id) FROM dim_especialidades x WHERE x.tipo_cargo_id = n.id HAVING count(*) = 1),
        c.especialidad_id
      ) AS especialidad_id
    FROM vig v
    JOIN dim_cargos c ON c.codigo_cargo = v.codigo_cargo
    LEFT JOIN dim_especialidades e ON e.id = c.especialidad_id
    JOIN dim_tipos_cargos n ON ltrim(n.codigo_registro, '0') = ltrim(c.codigo_registro, '0')
      AND lower(unaccent(n.nombre)) = lower(unaccent(v.literal_puesto))
    -- Cambia el puesto, o el cargo no tiene especialidad y el padrón se la da (Jorge, 15/12/2026).
    WHERE c.tipo_cargo_id IS DISTINCT FROM n.id
       OR (c.especialidad_id IS NULL AND EXISTS (SELECT 1 FROM dim_especialidades x
             WHERE x.tipo_cargo_id = n.id AND lower(unaccent(x.nombre)) = lower(unaccent(v.esp_padron))))`)
  return filas.map((f) => ({ codigoCargo: f.codigo_cargo, tipoCargoId: Number(f.tipo_cargo_id), puesto: f.puesto, especialidadId: f.especialidad_id === null ? null : Number(f.especialidad_id) }))
}

/** Aplica el plan en lote. Devuelve la cantidad de cargos actualizados. */
export async function aplicarPuestosDelPadron(plan: CambioPuestoCargo[], db: Db = prisma): Promise<number> {
  if (!plan.length) return 0
  let n = 0
  for (let i = 0; i < plan.length; i += 1000) {
    const lote = plan.slice(i, i + 1000)
    const values = Prisma.join(lote.map((c) => Prisma.sql`(${c.codigoCargo}::text, ${c.tipoCargoId}::int, ${c.puesto}::text, ${c.especialidadId}::int)`))
    n += await db.$executeRaw(Prisma.sql`
      UPDATE dim_cargos c SET tipo_cargo_id = v.tipo, literal_puesto = v.puesto, especialidad_id = v.esp
      FROM (VALUES ${values}) AS v(codigo, tipo, puesto, esp)
      WHERE c.codigo_cargo = v.codigo`)
    await db.$executeRaw(Prisma.sql`
      UPDATE dim_concurso co SET tipo_cargo_id = v.tipo, especialidad_id = v.esp, updated_at = now()
      FROM (VALUES ${values}) AS v(codigo, tipo, puesto, esp)
      WHERE co.codigo_cargo = v.codigo AND COALESCE(co.etapa, 1) = 1 AND co.estado::text NOT IN ('finalizado', 'suspendido')`)
  }
  return n
}
