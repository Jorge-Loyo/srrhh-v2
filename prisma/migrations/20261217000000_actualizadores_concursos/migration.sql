-- Actualizadores / CONCURSOS (sin aplicar): columnas nuevas en dim_concurso,
-- tabla de referencia del Mapeo MSGC y tablas de sesiones/archivos/items del actualizador.
-- Solo tablas dim_*. Sin FK a usuarios (usuario_id es referencia blanda).

ALTER TABLE dim_concurso
  ADD COLUMN id_sial_rol_baja   VARCHAR(50),
  ADD COLUMN codigo_cargo_mapeo VARCHAR(30);
CREATE INDEX dim_concurso_id_sial_rol_baja_idx ON dim_concurso(id_sial_rol_baja);

CREATE TABLE dim_mapeo_cargo (
  id            UUID         NOT NULL DEFAULT gen_random_uuid(),
  codigo_cargo  VARCHAR(30)  NOT NULL,
  id_sial_rol   VARCHAR(50),
  expediente    VARCHAR(150),
  fuente        VARCHAR(50),
  created_at    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT dim_mapeo_cargo_pkey PRIMARY KEY (id)
);
CREATE INDEX dim_mapeo_cargo_id_sial_rol_idx ON dim_mapeo_cargo(id_sial_rol);
CREATE INDEX dim_mapeo_cargo_expediente_idx ON dim_mapeo_cargo(expediente);

CREATE TABLE dim_actualizador_sesiones (
  id            UUID         NOT NULL DEFAULT gen_random_uuid(),
  tipo          VARCHAR(30)  NOT NULL DEFAULT 'concursos',
  estado        VARCHAR(30)  NOT NULL DEFAULT 'procesando',
  informe       JSONB,
  error_msg     TEXT,
  usuario_id    UUID,
  created_at    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  finalizado_at TIMESTAMPTZ(6),
  CONSTRAINT dim_actualizador_sesiones_pkey PRIMARY KEY (id)
);
CREATE INDEX dim_actualizador_sesiones_tipo_estado_idx ON dim_actualizador_sesiones(tipo, estado);
CREATE INDEX dim_actualizador_sesiones_created_at_idx ON dim_actualizador_sesiones(created_at);

CREATE TABLE dim_actualizador_archivos (
  id         UUID         NOT NULL DEFAULT gen_random_uuid(),
  sesion_id  UUID         NOT NULL,
  origen     VARCHAR(10)  NOT NULL,
  filename   VARCHAR(255) NOT NULL,
  sha256     VARCHAR(64),
  filas      INTEGER      NOT NULL DEFAULT 0,
  estado     VARCHAR(30)  NOT NULL DEFAULT 'procesando',
  CONSTRAINT dim_actualizador_archivos_pkey PRIMARY KEY (id),
  CONSTRAINT dim_actualizador_archivos_sesion_id_fkey FOREIGN KEY (sesion_id)
    REFERENCES dim_actualizador_sesiones(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX dim_actualizador_archivos_sesion_id_idx ON dim_actualizador_archivos(sesion_id);

CREATE TABLE dim_actualizador_items (
  id          UUID         NOT NULL DEFAULT gen_random_uuid(),
  sesion_id   UUID         NOT NULL,
  archivo_id  UUID         NOT NULL,
  categoria   VARCHAR(20)  NOT NULL, -- nuevo | modificado | sin_cambios | ambiguo | no_actualizado | solo_sistema
  clave       VARCHAR(200),
  concurso_id UUID,
  fila_origen INTEGER,
  motivo      VARCHAR(200),
  payload     JSONB,
  cambios     JSONB,
  aplicar     BOOLEAN      NOT NULL DEFAULT true,
  CONSTRAINT dim_actualizador_items_pkey PRIMARY KEY (id),
  CONSTRAINT dim_actualizador_items_sesion_id_fkey FOREIGN KEY (sesion_id)
    REFERENCES dim_actualizador_sesiones(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT dim_actualizador_items_archivo_id_fkey FOREIGN KEY (archivo_id)
    REFERENCES dim_actualizador_archivos(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX dim_actualizador_items_sesion_id_categoria_idx ON dim_actualizador_items(sesion_id, categoria);
CREATE INDEX dim_actualizador_items_archivo_id_idx ON dim_actualizador_items(archivo_id);
