-- dim_usuario_efectores: asigna efectores dim a usuarios (reemplaza usuario_siglas para el mundo dim)
CREATE TABLE IF NOT EXISTS dim_usuario_efectores (
  usuario_id UUID        NOT NULL REFERENCES dim_usuarios(id) ON DELETE CASCADE,
  efector    VARCHAR(20) NOT NULL REFERENCES dim_efectores(sigla) ON DELETE CASCADE,
  PRIMARY KEY (usuario_id, efector)
);

CREATE INDEX IF NOT EXISTS idx_dim_usuario_efectores_efector ON dim_usuario_efectores(efector);
