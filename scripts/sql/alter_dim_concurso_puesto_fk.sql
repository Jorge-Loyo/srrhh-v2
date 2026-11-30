-- Cambiar dim_concurso.puesto de VARCHAR a FK → dim_tipos_cargos.id

ALTER TABLE dim_concurso
  DROP COLUMN IF EXISTS puesto;

ALTER TABLE dim_concurso
  ADD COLUMN tipo_cargo_id INTEGER REFERENCES dim_tipos_cargos(id);

CREATE INDEX IF NOT EXISTS idx_dim_concurso_tipo_cargo ON dim_concurso(tipo_cargo_id);

-- Verificación
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name = 'dim_concurso' AND column_name = 'tipo_cargo_id';
