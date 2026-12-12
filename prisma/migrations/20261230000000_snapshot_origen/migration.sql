-- El snapshot del padrón guarda en la misma sesión las filas de Cargos Salud y de Bajas Salud. Para comparar
-- padrones (Desaparición, Cambios de campos) hay que saber de qué archivo es cada fila.
ALTER TABLE "dim_carga_padron_snapshot" ADD COLUMN IF NOT EXISTS "origen" VARCHAR(20);

-- Sesiones ya cargadas: cada archivo se insertó en un bloque contiguo de ids. Las filas de Bajas Salud no traen
-- jcat ni especialidad, así que el bloque de Bajas es el tramo inicial (si la sesión empezó por Bajas) o final
-- (si empezó por Cargos) de filas sin jcat ni especialidad.
WITH limites AS (
  SELECT sesion_id,
         min(id) AS primero,
         min(id) FILTER (WHERE jcat IS NOT NULL OR especialidad IS NOT NULL) AS pri_cargo,
         max(id) FILTER (WHERE jcat IS NOT NULL OR especialidad IS NOT NULL) AS ult_cargo
  FROM "dim_carga_padron_snapshot" GROUP BY sesion_id
)
UPDATE "dim_carga_padron_snapshot" s
SET origen = CASE
  WHEN l.pri_cargo IS NULL THEN 'bajas_salud'
  WHEN l.pri_cargo > l.primero AND s.id < l.pri_cargo THEN 'bajas_salud'
  WHEN l.pri_cargo = l.primero AND s.id > l.ult_cargo THEN 'bajas_salud'
  ELSE 'cargos_salud' END
FROM limites l
WHERE l.sesion_id = s.sesion_id AND s.origen IS NULL;

CREATE INDEX IF NOT EXISTS "dim_carga_padron_snapshot_sesion_id_origen_idx" ON "dim_carga_padron_snapshot" ("sesion_id", "origen");
