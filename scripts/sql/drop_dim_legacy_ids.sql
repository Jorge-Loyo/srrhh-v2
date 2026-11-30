-- Eliminar columnas de puente legacy (ya no se usan)
BEGIN;

ALTER TABLE dim_concurso
  DROP COLUMN IF EXISTS concurso_legacy_id;

ALTER TABLE dim_concurso_cph
  DROP COLUMN IF EXISTS concurso_cph_legacy_id;

ALTER TABLE dim_concurso_ceetps
  DROP COLUMN IF EXISTS concurso_ceetps_legacy_id;

COMMIT;
