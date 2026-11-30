SELECT
  (SELECT COUNT(*) FROM dim_cargos) AS total_dim_cargos,
  (SELECT COUNT(*) FROM dim_cargos WHERE estado = 'Concurso') AS en_concurso,
  (SELECT COUNT(*) FROM dim_cargos WHERE sub_estado IS NOT NULL) AS con_sub_estado,
  (SELECT COUNT(*) FROM dim_efectores) AS total_efectores,
  (SELECT COUNT(*) FROM dim_concurso) AS total_dim_concurso,
  (SELECT COUNT(*) FROM dim_concurso_cph) AS total_dim_concurso_cph,
  (SELECT COUNT(*) FROM dim_concurso_ceetps) AS total_dim_concurso_ceetps;

-- Muestra de dim_cargos para entender estructura real
SELECT codigo_cargo, codigo_registro, efector, estado, sub_estado, literal_puesto, especialidad_cargo
FROM dim_cargos
LIMIT 10;

-- Verificar que los codigos del Excel existen en dim_cargos
SELECT codigo_cargo, estado, sub_estado
FROM dim_cargos
WHERE codigo_cargo IN (
  'CPH-P-10676','CPH-G-06552','CPH-J-POF-02250',
  'ENF-ATP-00709','TEC-03642','SGAII-01704'
)
ORDER BY codigo_cargo;
