ALTER TABLE dim_concurso ADD COLUMN IF NOT EXISTS ee_baja VARCHAR(150);
ALTER TABLE dim_concurso ADD COLUMN IF NOT EXISTS ee_concurso VARCHAR(150);

INSERT INTO dim_carreras (codigo_registro, lit_cod_reg, activo) VALUES
  ('86', 'Carrera Profesional Hospitalaria POF', true),
  ('88', 'CAP Anexo 2', true),
  ('89', 'Nueva Carrera Administrativa II', true)
ON CONFLICT (codigo_registro) DO NOTHING;
