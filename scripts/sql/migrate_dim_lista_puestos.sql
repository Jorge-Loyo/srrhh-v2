CREATE TABLE IF NOT EXISTS dim_lista_puestos (
  id               SERIAL PRIMARY KEY,
  codigo_registro  VARCHAR(10)  NOT NULL REFERENCES dim_carreras(codigo_registro),
  tipo_cargo_id    INT          NOT NULL REFERENCES dim_tipos_cargos(id),
  especialidad_id  INT          REFERENCES dim_especialidades(id),
  nombre           VARCHAR(400) NOT NULL,
  activo           BOOLEAN      NOT NULL DEFAULT true,
  UNIQUE (codigo_registro, tipo_cargo_id, especialidad_id)
);
CREATE INDEX IF NOT EXISTS idx_dim_lista_puestos_carrera ON dim_lista_puestos(codigo_registro);
CREATE INDEX IF NOT EXISTS idx_dim_lista_puestos_tipo    ON dim_lista_puestos(tipo_cargo_id);
CREATE INDEX IF NOT EXISTS idx_dim_lista_puestos_activo  ON dim_lista_puestos(activo);
ALTER TABLE dim_concurso_cph    ADD COLUMN IF NOT EXISTS lista_puesto_id INT REFERENCES dim_lista_puestos(id);
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS lista_puesto_id INT REFERENCES dim_lista_puestos(id);
