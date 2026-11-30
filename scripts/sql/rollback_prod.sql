-- Rollback producción (ep-little-river) — orden FK correcto

BEGIN;

-- 1. Hijos de dim_concurso primero
DELETE FROM dim_concurso_ceetps
WHERE created_at >= '2026-11-27' AND created_at < '2026-11-28';

-- 2. Padre dim_concurso
DELETE FROM dim_concurso
WHERE created_at >= '2026-11-27' AND created_at < '2026-11-28'
  AND sesion_id IS NULL;

-- 3. Tipos de cargo de las carreras agregadas (antes de borrar las carreras)
DELETE FROM dim_tipos_cargos
WHERE codigo_registro IN ('86','88','89');

-- 4. Carreras agregadas por el script
DELETE FROM dim_carreras WHERE codigo_registro IN ('86','88','89');

COMMIT;

-- Verificación post-rollback
SELECT 'dim_concurso' AS tabla, COUNT(*) FROM dim_concurso
UNION ALL SELECT 'dim_concurso_ceetps', COUNT(*) FROM dim_concurso_ceetps
UNION ALL SELECT 'dim_carreras', COUNT(*) FROM dim_carreras
UNION ALL SELECT 'dim_tipos_cargos', COUNT(*) FROM dim_tipos_cargos;
