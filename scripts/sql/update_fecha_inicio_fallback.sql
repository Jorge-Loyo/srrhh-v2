-- Fallback final: registros con ee_concurso o ee_baja pero sin ninguna fecha
-- Usamos created_at::date como aproximación (fecha de carga del Excel)
-- Solo para los que tienen al menos un expediente (ya arrancaron)

UPDATE dim_concurso
SET fecha_inicio = created_at::date
WHERE fecha_inicio IS NULL
  AND (ee_concurso IS NOT NULL OR ee_baja IS NOT NULL);

-- Verificación final
SELECT tipo, COUNT(*) AS total, COUNT(fecha_inicio) AS con_fecha, COUNT(*) - COUNT(fecha_inicio) AS sin_fecha
FROM dim_concurso
GROUP BY tipo ORDER BY tipo;
