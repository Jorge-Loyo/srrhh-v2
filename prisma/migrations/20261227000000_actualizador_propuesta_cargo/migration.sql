-- Propuestas de cargo nuevo del Actualizador de concursos: el usuario acepta o rechaza cada una antes de confirmar la sesión.
CREATE TABLE IF NOT EXISTS dim_actualizador_propuesta_cargo (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sesion_id           UUID NOT NULL REFERENCES dim_actualizador_sesiones(id) ON DELETE CASCADE,
  item_id             UUID NOT NULL REFERENCES dim_actualizador_items(id) ON DELETE CASCADE,
  motivo              VARCHAR(30) NOT NULL,
  detalle             TEXT,
  prefijo             VARCHAR(20),
  datos               JSONB NOT NULL,
  estado              VARCHAR(15) NOT NULL DEFAULT 'pendiente',
  codigo_cargo_creado VARCHAR(30),
  created_at          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  resuelto_at         TIMESTAMPTZ(6)
);
CREATE UNIQUE INDEX IF NOT EXISTS dim_actualizador_propuesta_cargo_item_id_key ON dim_actualizador_propuesta_cargo (item_id);
CREATE INDEX IF NOT EXISTS dim_actualizador_propuesta_cargo_sesion_id_estado_idx ON dim_actualizador_propuesta_cargo (sesion_id, estado);
