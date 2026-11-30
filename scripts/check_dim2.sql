SELECT 'total_dim_cargos' AS tabla, COUNT(*)::text AS valor FROM dim_cargos
UNION ALL SELECT 'en_concurso', COUNT(*)::text FROM dim_cargos WHERE estado = 'Concurso'
UNION ALL SELECT 'con_sub_estado', COUNT(*)::text FROM dim_cargos WHERE sub_estado IS NOT NULL
UNION ALL SELECT 'total_efectores', COUNT(*)::text FROM dim_efectores
UNION ALL SELECT 'total_dim_concurso', COUNT(*)::text FROM dim_concurso
UNION ALL SELECT 'total_dim_concurso_cph', COUNT(*)::text FROM dim_concurso_cph
UNION ALL SELECT 'total_dim_concurso_ceetps', COUNT(*)::text FROM dim_concurso_ceetps;
