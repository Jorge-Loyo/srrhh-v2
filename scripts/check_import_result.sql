SELECT 'dim_concurso' AS tabla, COUNT(*)::text AS total FROM dim_concurso
UNION ALL SELECT 'dim_concurso_cph', COUNT(*)::text FROM dim_concurso_cph
UNION ALL SELECT 'dim_concurso_ceetps', COUNT(*)::text FROM dim_concurso_ceetps
UNION ALL SELECT 'cargos en Concurso', COUNT(*)::text FROM dim_cargos WHERE sub_estado = 'Concurso'
UNION ALL SELECT 'cargos Vacante', COUNT(*)::text FROM dim_cargos WHERE sub_estado = 'Vacante';

SELECT tipo, estado, COUNT(*) FROM dim_concurso GROUP BY tipo, estado ORDER BY tipo, estado;
