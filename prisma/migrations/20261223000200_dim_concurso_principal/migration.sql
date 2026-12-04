-- M3 (diseño 8.3): vínculo de la división 1 -> 2 (ENF- -> dos ENF-ATP-). NO APLICAR sin OK.
-- NULL = concurso suelto o principal; con valor = hermano de ese principal. Aditiva.
ALTER TABLE dim_concurso ADD COLUMN IF NOT EXISTS concurso_principal_id UUID REFERENCES dim_concurso(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS dim_concurso_principal_idx ON dim_concurso (concurso_principal_id);
