-- dim_etiquetas_cargo: etiquetas globales del cargo (dim_cargos)
CREATE TABLE IF NOT EXISTS dim_etiquetas_cargo (
  etiqueta_id  UUID        NOT NULL REFERENCES etiquetas(id) ON DELETE CASCADE,
  codigo_cargo VARCHAR(30) NOT NULL REFERENCES dim_cargos(codigo_cargo) ON DELETE CASCADE,
  PRIMARY KEY (etiqueta_id, codigo_cargo)
);

CREATE INDEX IF NOT EXISTS idx_dim_etiquetas_cargo_codigo ON dim_etiquetas_cargo(codigo_cargo);

-- dim_etiquetas_concurso: etiquetas del concurso dim (CPH o CEETPS)
CREATE TABLE IF NOT EXISTS dim_etiquetas_concurso (
  etiqueta_id  UUID NOT NULL REFERENCES etiquetas(id) ON DELETE CASCADE,
  concurso_id  UUID NOT NULL REFERENCES dim_concurso(id) ON DELETE CASCADE,
  PRIMARY KEY (etiqueta_id, concurso_id)
);

CREATE INDEX IF NOT EXISTS idx_dim_etiquetas_concurso_concurso ON dim_etiquetas_concurso(concurso_id);
