-- Ver codigos CPH reales en dim_cargos (muestra)
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto, especialidad_cargo
FROM dim_cargos
WHERE codigo_cargo LIKE 'CPH-P-%'
LIMIT 10;

-- Ver codigos JEFES
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto
FROM dim_cargos
WHERE codigo_cargo LIKE 'CPH-J-%'
LIMIT 5;

-- Ver codigos ENF
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto
FROM dim_cargos
WHERE codigo_cargo LIKE 'ENF-%'
LIMIT 5;

-- Ver codigos TEC
SELECT codigo_cargo, efector, estado, sub_estado, literal_puesto
FROM dim_cargos
WHERE codigo_cargo LIKE 'TEC-%'
LIMIT 5;

-- Buscar los codigos exactos del Excel (con padding diferente?)
SELECT codigo_cargo FROM dim_cargos WHERE codigo_cargo LIKE 'CPH-P-1067%';
SELECT codigo_cargo FROM dim_cargos WHERE codigo_cargo LIKE '%10676%';
