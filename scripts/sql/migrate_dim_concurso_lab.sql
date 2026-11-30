-- Migración BD laboratorio (ep-crimson-band)
-- Sincroniza dim_concurso, dim_concurso_cph y dim_concurso_ceetps con schema Prisma

-- ── dim_lista_puestos (nueva tabla) ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dim_lista_puestos (
  id               SERIAL PRIMARY KEY,
  codigo_registro  VARCHAR(10)  NOT NULL REFERENCES dim_carreras(codigo_registro),
  tipo_cargo_id    INTEGER      NOT NULL REFERENCES dim_tipos_cargos(id),
  especialidad_id  INTEGER      REFERENCES dim_especialidades(id),
  nombre           VARCHAR(400) NOT NULL,
  activo           BOOLEAN      NOT NULL DEFAULT true,
  UNIQUE (codigo_registro, tipo_cargo_id, especialidad_id)
);
CREATE INDEX IF NOT EXISTS idx_dim_lista_puestos_cr     ON dim_lista_puestos(codigo_registro);
CREATE INDEX IF NOT EXISTS idx_dim_lista_puestos_tipo   ON dim_lista_puestos(tipo_cargo_id);
CREATE INDEX IF NOT EXISTS idx_dim_lista_puestos_activo ON dim_lista_puestos(activo);

-- ── dim_concurso ─────────────────────────────────────────────────────────────
ALTER TABLE dim_concurso
  ADD COLUMN IF NOT EXISTS puesto        VARCHAR(200),
  ADD COLUMN IF NOT EXISTS ee_concurso   VARCHAR(150);

-- ── dim_concurso_cph ─────────────────────────────────────────────────────────
ALTER TABLE dim_concurso_cph
  ADD COLUMN IF NOT EXISTS lista_puesto_id INTEGER REFERENCES dim_lista_puestos(id);

-- ── dim_concurso_ceetps ──────────────────────────────────────────────────────
ALTER TABLE dim_concurso_ceetps
  ADD COLUMN IF NOT EXISTS suspendido               BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pendiente_autorizacion   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS inscripcion_cerrada      BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS orden_merito_confirmado  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fecha_insc_desde         DATE,
  ADD COLUMN IF NOT EXISTS fecha_insc_hasta         DATE,
  ADD COLUMN IF NOT EXISTS fecha_cierre_inscripcion DATE,
  ADD COLUMN IF NOT EXISTS q_inscriptos             INTEGER,
  ADD COLUMN IF NOT EXISTS fecha_examen             DATE,
  ADD COLUMN IF NOT EXISTS fecha_orden_merito       DATE,
  ADD COLUMN IF NOT EXISTS observaciones            TEXT,
  ADD COLUMN IF NOT EXISTS dispo_desierta           VARCHAR(50),
  ADD COLUMN IF NOT EXISTS fecha_dispo_desierta     DATE,
  ADD COLUMN IF NOT EXISTS lista_puesto_id          INTEGER REFERENCES dim_lista_puestos(id),
  ADD COLUMN IF NOT EXISTS designado_ref_cuil       VARCHAR(11),
  ADD COLUMN IF NOT EXISTS designado_ref_nombre     VARCHAR(200);
