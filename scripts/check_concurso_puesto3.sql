-- Join correcto con cast
SELECT dcon.codigo_cargo,
       dc.cargo_id_sistema,
       dp.literal_puesto   AS lp_puestos,
       dp.especialidad     AS esp_puestos,
       dcon.especialidad   AS esp_concurso
FROM dim_concurso dcon
JOIN dim_cargos dc ON dc.codigo_cargo = dcon.codigo_cargo
LEFT JOIN dim_puestos dp ON dp.id_sial_rol = dc.cargo_id_sistema::text
WHERE dc.cargo_id_sistema IS NOT NULL
LIMIT 20;

-- Cuántos dim_cargos tienen cargo_id_sistema poblado (para saber cobertura)
SELECT
  count(*) FILTER (WHERE cargo_id_sistema IS NOT NULL) AS con_id_sistema,
  count(*) AS total
FROM dim_cargos
WHERE codigo_cargo IN (SELECT codigo_cargo FROM dim_concurso WHERE codigo_cargo IS NOT NULL);
