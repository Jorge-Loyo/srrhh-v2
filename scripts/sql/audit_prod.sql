-- Auditoría de daño en producción (ep-little-river)
SELECT 'dim_concurso' AS tabla, COUNT(*) AS filas FROM dim_concurso
UNION ALL SELECT 'dim_concurso_cph', COUNT(*) FROM dim_concurso_cph
UNION ALL SELECT 'dim_concurso_ceetps', COUNT(*) FROM dim_concurso_ceetps
UNION ALL SELECT 'dim_tipos_cargos', COUNT(*) FROM dim_tipos_cargos
UNION ALL SELECT 'dim_carreras', COUNT(*) FROM dim_carreras
UNION ALL SELECT 'dim_especialidades', COUNT(*) FROM dim_especialidades
UNION ALL SELECT 'dim_lista_puestos', COUNT(*) FROM dim_lista_puestos
UNION ALL SELECT 'dim_incidencias', COUNT(*) FROM dim_incidencias;
