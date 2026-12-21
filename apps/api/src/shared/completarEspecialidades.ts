// Completa la especialidad de los cargos que la tienen vacía (dim_cargos.especialidad_id), sin inventar nada: cada paso
// usa una fuente que ya dice la especialidad y exige que exista con ese nombre en el catálogo del puesto del cargo
// (dim_especialidades). Solo toca cargos vigentes o en validación con la especialidad vacía.
//
// Orden (el padrón es ley, Jorge 15/12/2026):
//   1. CEETPS (83, 85, 87): el puesto tiene una única especialidad en el catálogo (en esas carreras es el oficio).
//   2. El padrón: la especialidad del puesto del último ocupante (dim_puestos).
//   3. El concurso del cargo (el más reciente que la tenga).
//   4. El histórico del padrón (padron_historico) del último ocupante.
//   5. Suplente de guardia (SG): la de su cargo de guardia CPH-G.
//   6. Profesional de la guardia médico: "sin especialidad" (regla del POU), si el catálogo la tiene.
//   7. La ficha de la persona (dim_personas.especialidad) del último ocupante.
// Los nombres se comparan sin tildes ni mayúsculas, exactos: lo que no coincide queda vacío y se informa.
import { Prisma } from '@prisma/client'
import { prisma } from './prisma.js'

type Db = Pick<typeof prisma, '$executeRaw'>
export interface ResultadoEspecialidades { paso: string; cargos: number }

const NORM = (col: string) => `lower(unaccent(trim(${col})))`
const VIGENTES = `c.especialidad_id IS NULL AND c.estado <> 'No vigente' AND c.tipo_cargo_id IS NOT NULL`

/** Último ocupante (la actividad abierta primero) de cada cargo con especialidad vacía, con la fuente indicada. */
function pasoPorOcupante(nombre: string, columnaTexto: string, fuentes: string): { nombre: string; sql: string } {
  return {
    nombre,
    sql: `
    UPDATE dim_cargos c SET especialidad_id = m.esp_id
    FROM (
      SELECT DISTINCT ON (c.codigo_cargo) c.codigo_cargo, e.id AS esp_id
      FROM dim_cargos c
      JOIN dim_actividad_hechos a ON a.codigo_cargo = c.codigo_cargo
      ${fuentes}
      JOIN dim_especialidades e ON e.tipo_cargo_id = c.tipo_cargo_id AND ${NORM('e.nombre')} = ${NORM(columnaTexto)}
      WHERE ${VIGENTES} AND coalesce(${columnaTexto}, '') <> ''
      ORDER BY c.codigo_cargo, (a.fecha_hasta IS NULL) DESC, a.fecha_desde DESC, a.id DESC, e.id
    ) m
    WHERE c.codigo_cargo = m.codigo_cargo AND c.especialidad_id IS NULL`,
  }
}

const PASOS: { nombre: string; sql: string }[] = [
  {
    nombre: 'puesto con una única especialidad',
    sql: `
    UPDATE dim_cargos c SET especialidad_id = x.id
    FROM (SELECT tipo_cargo_id, min(id) AS id FROM dim_especialidades WHERE activo GROUP BY tipo_cargo_id HAVING count(*) = 1) x
    WHERE c.tipo_cargo_id = x.tipo_cargo_id AND ${VIGENTES} AND ltrim(c.codigo_registro, '0') IN ('83', '85', '87')`,
  },
  pasoPorOcupante('padrón (puesto del ocupante)', 'p.especialidad', 'JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol'),
  {
    nombre: 'concurso del cargo',
    sql: `
    UPDATE dim_cargos c SET especialidad_id = m.esp_id
    FROM (
      SELECT DISTINCT ON (k.codigo_cargo) k.codigo_cargo, k.especialidad_id AS esp_id
      FROM dim_concurso k JOIN dim_especialidades e ON e.id = k.especialidad_id
      JOIN dim_cargos c ON c.codigo_cargo = k.codigo_cargo AND e.tipo_cargo_id = c.tipo_cargo_id
      WHERE k.especialidad_id IS NOT NULL AND ${VIGENTES}
      ORDER BY k.codigo_cargo, k.created_at DESC
    ) m
    WHERE c.codigo_cargo = m.codigo_cargo AND c.especialidad_id IS NULL`,
  },
  pasoPorOcupante(
    'histórico del padrón',
    'h.especialidad',
    `JOIN (SELECT DISTINCT ON (rol) rol, especialidad FROM (
        SELECT substring(id_sial_rol FROM '^([0-9]+-[0-9]+)') AS rol, especialidad, fecha_asignada FROM padron_historico WHERE coalesce(especialidad, '') <> ''
      ) z ORDER BY rol, fecha_asignada DESC) h ON h.rol = a.id_sial_rol`,
  ),
  {
    nombre: 'suplente de guardia (la de su cargo de guardia)',
    sql: `
    UPDATE dim_cargos c SET especialidad_id = m.esp_id
    FROM (
      SELECT DISTINCT ON (c.codigo_cargo) c.codigo_cargo, e.id AS esp_id
      FROM dim_cargos c
      JOIN dim_cargos g ON g.codigo_cargo = c.cargo_guardia_codigo AND g.especialidad_id IS NOT NULL
      JOIN dim_especialidades eg ON eg.id = g.especialidad_id
      JOIN dim_especialidades e ON e.tipo_cargo_id = c.tipo_cargo_id AND ${NORM('e.nombre')} = ${NORM('eg.nombre')}
      WHERE ${VIGENTES} AND c.cargo_guardia_codigo IS NOT NULL
      ORDER BY c.codigo_cargo, e.id
    ) m
    WHERE c.codigo_cargo = m.codigo_cargo AND c.especialidad_id IS NULL`,
  },
  {
    nombre: 'profesional de la guardia: sin especialidad',
    sql: `
    UPDATE dim_cargos c SET especialidad_id = e.id
    FROM dim_tipos_cargos t, dim_especialidades e
    WHERE t.id = c.tipo_cargo_id AND ${NORM('t.nombre')} = 'profesional guardia medico'
      AND e.tipo_cargo_id = c.tipo_cargo_id AND ${NORM('e.nombre')} = 'sin especialidad' AND ${VIGENTES}`,
  },
  pasoPorOcupante('ficha de la persona', 'pe.especialidad', 'JOIN dim_personas pe ON pe.cuil = a.cuil'),
]

class SoloSimulacion extends Error {
  constructor(readonly resultado: ResultadoEspecialidades[]) { super('simulacion') }
}

/** Aplica los pasos en orden. Con `aplicar: false` calcula cuántos cargos completaría cada paso y deshace todo. */
export async function completarEspecialidadesVacias(opts: { aplicar: boolean } = { aplicar: true }): Promise<ResultadoEspecialidades[]> {
  const correr = async (tx: Db): Promise<ResultadoEspecialidades[]> => {
    const out: ResultadoEspecialidades[] = []
    for (const p of PASOS) out.push({ paso: p.nombre, cargos: await tx.$executeRaw(Prisma.raw(p.sql)) })
    return out
  }
  // Aplicar: cada paso es un UPDATE atómico y reejecutable, no hace falta una transacción larga.
  if (opts.aplicar) return correr(prisma)
  try {
    await prisma.$transaction(async (tx) => { throw new SoloSimulacion(await correr(tx as never)) }, { timeout: 120_000, maxWait: 20_000 })
  } catch (e) {
    if (e instanceof SoloSimulacion) return e.resultado
    throw e
  }
  return []
}
