import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'

// Vínculo de cada cargo POU (CPH-G y jefaturas de guardia CPH-J-POU) con su fila de la norma POU que se declara semanalmente
// (dim_pou_ocupacion: efector + perfil + especialidad). Se guarda en dim_cargos.pou_id.
//
// Prioridad para elegir la fila (el padrón es ley; el cargo ya toma puesto y especialidad del padrón):
//   1. Fila POU del efector con el perfil y la especialidad que corresponden al tipo de cargo.
//   2. Fila POU con una especialidad equivalente (pou_especialidad_mapeo).
//   3. Si no hay ninguna, la fila a la que la carga del POU vinculó el puesto del ocupante
//      (dim_pou_ocupacion_puestos). Va última porque ese vínculo no se borra y puede quedar viejo.
// Si hay más de una candidata del mismo nivel se prefiere la que tiene dotación declarada.
// Los cargos No vigentes y los que no tienen fila en la norma de su efector quedan sin vínculo.

const PERFIL_POU = `
  CASE
    WHEN t.nombre = 'especialista en la guardia medico' THEN 'especialista en la guardia medico'
    WHEN t.nombre = 'profesional guardia medico'        THEN 'profesional de la guardia medico'
    WHEN c.codigo_cargo LIKE 'CPH-G-%'                  THEN 'profesional de la salud'
    WHEN t.nombre LIKE 'jefe unidad%' OR t.nombre LIKE 'jefatura unid%'   THEN 'jefe de unidad'
    WHEN t.nombre LIKE 'jefe seccion%' OR t.nombre LIKE 'jefatura secc%' THEN 'jefe de seccion'
  END`

const ESPECIALIDAD_POU = `
  CASE t.nombre
    WHEN 'especialista en la guardia medico' THEN e.nombre
    WHEN 'profesional guardia medico'        THEN 'sin especialidad'
    WHEN 'kinesiologo de guardia'            THEN 'kinesiologo/a'
    WHEN 'bioquimico de guardia'             THEN 'bioquimico/a'
    WHEN 'farmaceutico de guardia'           THEN 'farmaceutico/a'
    WHEN 'obstetrica de guardia'             THEN 'obstetrica'
    WHEN 'psicologo de guardia'              THEN 'psicologo/a'
    WHEN 'asistente social de guardia'       THEN 'trabajador/a social'
    WHEN 'trabajador social de guardia'      THEN 'trabajador/a social'
    WHEN 'odontologo de guardia'             THEN 'odontologo/a'
    WHEN 'bacteriologo de guardia'           THEN 'bacteriologo/a'
    WHEN 'fonoaudiologo de guardia'          THEN 'fonoaudiologia'
    WHEN 'terapista ocupacional de guardia'  THEN 'terapia ocupacional'
    ELSE CASE
      WHEN t.nombre LIKE 'jefe unidad%' OR t.nombre LIKE 'jefatura unid%'   THEN 'jefe de unidad'
      WHEN t.nombre LIKE 'jefe seccion%' OR t.nombre LIKE 'jefatura secc%' THEN 'jefe de seccion'
    END
  END`

export const SQL_VINCULAR_CARGOS_POU = `
  WITH base AS (
    SELECT c.codigo_cargo, c.efector, c.estado,
           ${PERFIL_POU} AS perfil, ${ESPECIALIDAD_POU} AS especialidad
    FROM dim_cargos c
    LEFT JOIN dim_tipos_cargos t ON t.id = c.tipo_cargo_id
    LEFT JOIN dim_especialidades e ON e.id = c.especialidad_id
    WHERE c.codigo_cargo LIKE 'CPH-G-%' OR c.codigo_cargo LIKE 'CPH-J-POU-%'
  ),
  candidatas AS (
    SELECT b.codigo_cargo, op.pou_id, 3 AS nivel
    FROM base b
    JOIN dim_actividad_hechos a ON a.codigo_cargo = b.codigo_cargo AND a.fecha_hasta IS NULL
    JOIN dim_pou_ocupacion_puestos op ON op.id_sial_rol = a.id_sial_rol
    JOIN dim_pou_ocupacion p ON p.id = op.pou_id AND p.sigla = b.efector
    UNION ALL
    SELECT b.codigo_cargo, p.id, 1
    FROM base b
    JOIN dim_pou_ocupacion p ON p.sigla = b.efector AND p.perfil = b.perfil AND p.especialidad = b.especialidad
    UNION ALL
    SELECT b.codigo_cargo, p.id, 2
    FROM base b
    JOIN pou_especialidad_mapeo m ON lower(m.especialidad_cargo) = b.especialidad
    JOIN dim_pou_ocupacion p ON p.sigla = b.efector AND p.perfil = b.perfil AND p.especialidad = lower(m.especialidad_pou)
  ),
  elegida AS (
    SELECT DISTINCT ON (k.codigo_cargo) k.codigo_cargo, k.pou_id
    FROM candidatas k
    JOIN dim_pou_ocupacion p ON p.id = k.pou_id
    ORDER BY k.codigo_cargo, k.nivel, (COALESCE(p.dotacion_total, 0) > 0) DESC, p.especialidad
  ),
  destino AS (
    SELECT b.codigo_cargo, CASE WHEN b.estado = 'No vigente' THEN NULL ELSE el.pou_id END AS pou_id
    FROM base b
    LEFT JOIN elegida el ON el.codigo_cargo = b.codigo_cargo
  )
  UPDATE dim_cargos c SET pou_id = d.pou_id
  FROM destino d
  WHERE c.codigo_cargo = d.codigo_cargo AND c.pou_id IS DISTINCT FROM d.pou_id`

/** Recalcula dim_cargos.pou_id de todos los CPH-G y CPH-J-POU. Devuelve cuántos cargos cambiaron de vínculo. */
export async function vincularCargosPou(): Promise<number> {
  return prisma.$executeRaw(Prisma.raw(SQL_VINCULAR_CARGOS_POU))
}
