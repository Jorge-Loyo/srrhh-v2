-- Seed dim_tipos_cargos + dim_especialidades desde dim_puestos
-- Jerarquía: dim_carreras → dim_tipos_cargos → dim_especialidades

-- ── 1. Limpiar y repoblar dim_tipos_cargos ───────────────────────────────────
TRUNCATE dim_especialidades RESTART IDENTITY CASCADE;
TRUNCATE dim_tipos_cargos   RESTART IDENTITY CASCADE;

INSERT INTO dim_tipos_cargos (codigo_registro, nombre, tipo_cargo, activo)
SELECT DISTINCT
  p.codigo_registro,
  p.literal_puesto AS nombre,
  CASE
    WHEN p.literal_puesto ILIKE '%jefe%'
      OR p.literal_puesto ILIKE '%director%'
      OR p.literal_puesto ILIKE '%coordinador%'
      OR p.literal_puesto ILIKE '%subdirector%'
      OR p.literal_puesto ILIKE '%vicedirector%'
      OR p.literal_puesto ILIKE '%supervisor%'
      OR p.literal_puesto ILIKE '%subjefe%'
    THEN 'conduccion'
    ELSE 'ejecucion'
  END AS tipo_cargo,
  true AS activo
FROM dim_puestos p
INNER JOIN dim_carreras c ON c.codigo_registro = p.codigo_registro
WHERE p.literal_puesto IS NOT NULL
  AND trim(p.literal_puesto) <> ''
ON CONFLICT (codigo_registro, nombre) DO NOTHING;

-- ── 2. Poblar dim_especialidades ─────────────────────────────────────────────
-- Solo donde especialidad es distinta al literal_puesto (evita duplicados sin sentido)
INSERT INTO dim_especialidades (tipo_cargo_id, nombre, activo)
SELECT DISTINCT
  tc.id AS tipo_cargo_id,
  p.especialidad AS nombre,
  true AS activo
FROM dim_puestos p
INNER JOIN dim_tipos_cargos tc
  ON tc.codigo_registro = p.codigo_registro
  AND tc.nombre = p.literal_puesto
WHERE p.especialidad IS NOT NULL
  AND trim(p.especialidad) <> ''
  AND p.especialidad <> p.literal_puesto
ON CONFLICT (tipo_cargo_id, nombre) DO NOTHING;

-- ── Resumen ──────────────────────────────────────────────────────────────────
SELECT 'dim_tipos_cargos'  AS tabla, COUNT(*) FROM dim_tipos_cargos
UNION ALL
SELECT 'dim_especialidades', COUNT(*) FROM dim_especialidades;
