-- Migración: mover ee_concurso y fecha_ee_concurso de dim_concurso_cph al padre dim_concurso
-- Los campos ya existen en dim_concurso (agregados en migración anterior).
-- Solo se eliminan de la tabla hija.

ALTER TABLE dim_concurso_cph
  DROP COLUMN IF EXISTS ee_concurso,
  DROP COLUMN IF EXISTS fecha_ee_concurso;
