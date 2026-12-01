-- B-12: una sola incidencia pendiente por (tipo, id_sial_rol).
-- 1) Borrar duplicadas pendientes conservando la más antigua.
DELETE FROM dim_incidencias d
USING (
  SELECT id,
         row_number() OVER (PARTITION BY tipo, id_sial_rol ORDER BY created_at, id) AS rn
  FROM dim_incidencias
  WHERE estado = 'pendiente' AND id_sial_rol IS NOT NULL
) x
WHERE d.id = x.id AND x.rn > 1;

-- 2) Índice único parcial (skipDuplicates de createMany pasa a ser ON CONFLICT DO NOTHING efectivo).
CREATE UNIQUE INDEX IF NOT EXISTS dim_incidencias_tipo_rol_pendiente_key
  ON dim_incidencias (tipo, id_sial_rol)
  WHERE estado = 'pendiente' AND id_sial_rol IS NOT NULL;
