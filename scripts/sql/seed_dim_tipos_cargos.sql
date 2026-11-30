-- Poblar dim_tipos_cargos desde dim_puestos
-- Los literal_puesto del padrón ya están en minúsculas y sin acentos.
-- Se inserta un tipo_cargo por cada combinación única (codigo_registro, literal_puesto).
-- Se omiten los que ya existen (ON CONFLICT DO NOTHING).

INSERT INTO dim_tipos_cargos (codigo_registro, nombre, tipo_cargo, activo)
SELECT DISTINCT
  p.codigo_registro,
  p.literal_puesto AS nombre,
  -- Heurística: si contiene 'jefe' o 'director' o 'coordinador' → conduccion, sino ejecucion
  CASE
    WHEN p.literal_puesto ILIKE '%jefe%'
      OR p.literal_puesto ILIKE '%director%'
      OR p.literal_puesto ILIKE '%coordinador%'
      OR p.literal_puesto ILIKE '%subdirector%'
      OR p.literal_puesto ILIKE '%vicedirector%'
      OR p.literal_puesto ILIKE '%supervisor%'
      OR p.literal_puesto ILIKE '%jefatura%'
    THEN 'conduccion'
    ELSE 'ejecucion'
  END AS tipo_cargo,
  true AS activo
FROM dim_puestos p
WHERE p.literal_puesto IS NOT NULL
  AND p.codigo_registro IS NOT NULL
  AND trim(p.literal_puesto) <> ''
  AND p.literal_puesto NOT IN ('no aplica', '-', '--')
ON CONFLICT (codigo_registro, nombre) DO NOTHING;

-- Resultado
SELECT codigo_registro, COUNT(*) AS tipos
FROM dim_tipos_cargos
GROUP BY codigo_registro
ORDER BY codigo_registro;
