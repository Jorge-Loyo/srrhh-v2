-- ENF-ATP-00709 -> normalizar a ENF-000709?
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto, especialidad_cargo
FROM dim_cargos WHERE codigo_cargo = 'ENF-000709';

-- ENF-ATP: buscar por numero
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto, especialidad_cargo
FROM dim_cargos WHERE codigo_cargo LIKE 'ENF-%709';

-- CPH-J-POF-02250 -> CPH-J-P-002250?
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto
FROM dim_cargos WHERE codigo_cargo = 'CPH-J-P-002250';

-- Confirmar patron padding: CPH-P-10676 -> CPH-P-010676
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto, especialidad_cargo
FROM dim_cargos WHERE codigo_cargo = 'CPH-P-010676';

-- TEC-03642 -> TEC-003642
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto
FROM dim_cargos WHERE codigo_cargo = 'TEC-003642';

-- SGAII-01704 -> SGAII-001704
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto
FROM dim_cargos WHERE codigo_cargo = 'SGAII-001704';

-- ENF-J: ver muestra para entender si ATP mapea a ENF-J
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto, especialidad_cargo
FROM dim_cargos WHERE codigo_cargo LIKE 'ENF-J-%' LIMIT 5;

-- Ver todos los sub-prefijos de ENF
SELECT DISTINCT 
  regexp_replace(codigo_cargo, '^(ENF-[A-Z]*-?).*', '\1') AS sub_prefijo,
  COUNT(*)
FROM dim_cargos WHERE codigo_cargo LIKE 'ENF-%'
GROUP BY sub_prefijo ORDER BY COUNT(*) DESC;
