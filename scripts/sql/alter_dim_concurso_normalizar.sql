-- Normalizar dim_concurso
-- 1. Agregar especialidad_id FK → dim_especialidades
-- 2. Eliminar literal_puesto (redundante con codigo_registro → dim_carreras)
-- 3. Eliminar especialidad VARCHAR (reemplazada por especialidad_id)

ALTER TABLE dim_concurso
  ADD COLUMN IF NOT EXISTS especialidad_id INTEGER REFERENCES dim_especialidades(id);

CREATE INDEX IF NOT EXISTS idx_dim_concurso_especialidad ON dim_concurso(especialidad_id);

ALTER TABLE dim_concurso
  DROP COLUMN IF EXISTS literal_puesto,
  DROP COLUMN IF EXISTS especialidad;

-- Verificación
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name = 'dim_concurso'
ORDER BY ordinal_position;
