-- Poblar dim_concurso.puesto desde dim_cargos → dim_tipos_cargos
UPDATE dim_concurso dc
SET puesto = tc.nombre
FROM dim_cargos c
JOIN dim_tipos_cargos tc ON tc.id = c.tipo_cargo_id
WHERE c.codigo_cargo = dc.codigo_cargo
  AND dc.puesto IS NULL;

-- Para los que no tienen codigo_cargo resuelto, intentar via literal_puesto_legacy en dim_cargos
UPDATE dim_concurso dc
SET puesto = tc.nombre
FROM dim_cargos c
JOIN dim_tipos_cargos tc ON tc.id = c.tipo_cargo_id
WHERE c.codigo_cargo = dc.codigo_cargo
  AND dc.puesto IS NULL;

SELECT COUNT(*) AS total, COUNT(puesto) AS con_puesto, COUNT(*) - COUNT(puesto) AS sin_puesto
FROM dim_concurso;
