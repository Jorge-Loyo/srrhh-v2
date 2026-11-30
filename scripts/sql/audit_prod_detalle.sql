-- ¿Qué columnas tiene dim_concurso en prod?
SELECT column_name FROM information_schema.columns WHERE table_name = 'dim_concurso' ORDER BY ordinal_position;

-- ¿Qué columnas tiene dim_concurso_ceetps en prod?
SELECT column_name FROM information_schema.columns WHERE table_name = 'dim_concurso_ceetps' ORDER BY ordinal_position;

-- ¿Cuándo se insertaron los registros de dim_concurso?
SELECT MIN(created_at), MAX(created_at), COUNT(*) FROM dim_concurso;

-- ¿Había datos antes? Ver si hay sesion_id (vendrían del proceso normal)
SELECT sesion_id IS NOT NULL AS tiene_sesion, COUNT(*) FROM dim_concurso GROUP BY 1;

-- Muestra de dim_concurso para ver origen
SELECT tipo, motivo_origen, efector, codigo_registro, literal_puesto, puesto, estado, created_at
FROM dim_concurso ORDER BY created_at LIMIT 5;
