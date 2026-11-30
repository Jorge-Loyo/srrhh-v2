-- Jefes CPH: ver todos los prefijos distintos
SELECT DISTINCT LEFT(codigo_cargo, 8) AS prefijo, COUNT(*) 
FROM dim_cargos WHERE codigo_cargo LIKE 'CPH-J-%'
GROUP BY prefijo ORDER BY prefijo;

-- ENF-ATP: existe ese prefijo?
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto, especialidad_cargo
FROM dim_cargos WHERE codigo_cargo LIKE 'ENF-ATP-%' LIMIT 5;

-- SGAII: existe?
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto
FROM dim_cargos WHERE codigo_cargo LIKE 'SGAII-%' LIMIT 5;

-- CPH-G: existe?
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto, especialidad_cargo
FROM dim_cargos WHERE codigo_cargo LIKE 'CPH-G-%' LIMIT 5;

-- Ver todos los prefijos distintos en dim_cargos
SELECT DISTINCT 
  CASE 
    WHEN codigo_cargo ~ '^[A-Z]+-[A-Z]+-[A-Z]+-' THEN regexp_replace(codigo_cargo, '^([A-Z]+-[A-Z]+-[A-Z]+-).*', '\1')
    WHEN codigo_cargo ~ '^[A-Z]+-[A-Z]+-' THEN regexp_replace(codigo_cargo, '^([A-Z]+-[A-Z]+-).*', '\1')
    ELSE regexp_replace(codigo_cargo, '^([A-Z]+-).*', '\1')
  END AS prefijo,
  COUNT(*)
FROM dim_cargos
GROUP BY prefijo
ORDER BY COUNT(*) DESC
LIMIT 20;
