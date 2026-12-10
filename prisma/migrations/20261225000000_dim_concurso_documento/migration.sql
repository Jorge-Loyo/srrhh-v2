-- Documentos de inicio (validación / autorización) editados por el usuario. Sin fila, el PDF se genera con los datos del concurso.
CREATE TABLE IF NOT EXISTS dim_concurso_documento (
  concurso_id    UUID        NOT NULL REFERENCES dim_concurso(id) ON DELETE CASCADE,
  documento      VARCHAR(20) NOT NULL CHECK (documento IN ('validacion', 'autorizacion')),
  contenido      JSONB       NOT NULL,
  editado_por_id UUID,
  updated_at     TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  PRIMARY KEY (concurso_id, documento)
);
