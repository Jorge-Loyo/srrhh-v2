-- Qué tiene dim_cargos.literal_puesto para los mismos cargos
SELECT dcon.codigo_cargo,
       dcon.literal_puesto   AS lp_concurso,
       dc.literal_puesto     AS lp_cargos,
       dcon.especialidad     AS esp_concurso
FROM dim_concurso dcon
JOIN dim_cargos dc ON dc.codigo_cargo = dcon.codigo_cargo
LIMIT 20;

-- Cuántos dim_concurso tienen literal_puesto = nombre de carrera (mal)
SELECT literal_puesto, count(*)
FROM dim_concurso
GROUP BY literal_puesto
ORDER BY count(*) DESC
LIMIT 15;

-- Cuántos dim_cargos tienen literal_puesto útil
SELECT literal_puesto, count(*)
FROM dim_cargos
WHERE codigo_cargo IN (SELECT codigo_cargo FROM dim_concurso WHERE codigo_cargo IS NOT NULL)
GROUP BY literal_puesto
ORDER BY count(*) DESC
LIMIT 15;
