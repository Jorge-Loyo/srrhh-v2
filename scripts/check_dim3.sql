-- Muestra de dim_cargos
SELECT codigo_cargo, codigo_registro, efector, estado, sub_estado, literal_puesto, especialidad_cargo
FROM dim_cargos LIMIT 8;

-- Verificar codigos del Excel en dim_cargos
SELECT codigo_cargo, codigo_registro, efector, estado, sub_estado, literal_puesto
FROM dim_cargos
WHERE codigo_cargo IN (
  'CPH-P-10676','CPH-G-06552','CPH-J-POF-02250',
  'ENF-ATP-00709','TEC-03642','SGAII-01704','TEC-03590','TEC-03665'
);

-- Cuantos codigos del Excel matchean (CPH)
SELECT COUNT(*) AS cph_match
FROM dim_cargos
WHERE codigo_cargo LIKE 'CPH-%';

-- CEETPS
SELECT COUNT(*) AS ceetps_match
FROM dim_cargos
WHERE codigo_cargo LIKE 'ENF-%' OR codigo_cargo LIKE 'TEC-%' OR codigo_cargo LIKE 'SGAII-%';

-- Valores distintos de estado y sub_estado
SELECT estado, sub_estado, COUNT(*) FROM dim_cargos GROUP BY estado, sub_estado ORDER BY COUNT(*) DESC LIMIT 15;
