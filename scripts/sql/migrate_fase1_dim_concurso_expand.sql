-- =============================================================================
-- FASE 1: Expansión dim_concurso_cph, dim_concurso_ceetps + nuevas tablas dim
-- =============================================================================

-- 1. Enum DimEstadoConcurso
CREATE TYPE "DimEstadoConcurso" AS ENUM (
  'no_iniciado', 'autorizado', 'activo', 'finalizado', 'suspendido'
);

-- 2. Migrar dim_concurso.estado de VARCHAR a enum
ALTER TABLE dim_concurso
  ALTER COLUMN estado DROP DEFAULT,
  ALTER COLUMN estado TYPE "DimEstadoConcurso"
    USING estado::"DimEstadoConcurso",
  ALTER COLUMN estado SET DEFAULT 'no_iniciado';

-- 3. Enum DimEstadoOrdenMerito
CREATE TYPE "DimEstadoOrdenMerito" AS ENUM ('vigente', 'prorrogada', 'vencida');

-- =============================================================================
-- 4. Expandir dim_concurso_cph
-- =============================================================================
ALTER TABLE dim_concurso_cph
  -- Puesto solicitado
  ADD COLUMN IF NOT EXISTS especialidad_solicitada       VARCHAR(200),
  ADD COLUMN IF NOT EXISTS puesto_solicitado             VARCHAR(200),
  ADD COLUMN IF NOT EXISTS puesto_cargo_solicitado_id    UUID,
  ADD COLUMN IF NOT EXISTS sigla_solicitada              VARCHAR(20),
  ADD COLUMN IF NOT EXISTS codigo_registro_solicitado_id UUID,
  ADD COLUMN IF NOT EXISTS cambio_especialidad           BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS motivo_cambio_especialidad    TEXT,
  ADD COLUMN IF NOT EXISTS pendiente_autorizacion        BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS aprobado_director             BOOLEAN NOT NULL DEFAULT false,
  -- Llamado / inscripción
  ADD COLUMN IF NOT EXISTS sorteo_jurado                 DATE,
  ADD COLUMN IF NOT EXISTS disposicion                   VARCHAR(100),
  ADD COLUMN IF NOT EXISTS fecha_insc_desde              DATE,
  ADD COLUMN IF NOT EXISTS fecha_insc_hasta              DATE,
  ADD COLUMN IF NOT EXISTS inscripcion_cerrada           BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fecha_cierre_inscripcion      DATE,
  ADD COLUMN IF NOT EXISTS q_inscriptos                  INT,
  ADD COLUMN IF NOT EXISTS presentados_confirmados       BOOLEAN NOT NULL DEFAULT false,
  -- Examen / OM
  ADD COLUMN IF NOT EXISTS fecha_examen                  DATE,
  ADD COLUMN IF NOT EXISTS fecha_orden_merito            DATE,
  ADD COLUMN IF NOT EXISTS orden_merito_confirmado       BOOLEAN NOT NULL DEFAULT false,
  -- IFACS / INSAL
  ADD COLUMN IF NOT EXISTS fecha_ifacs                   DATE,
  ADD COLUMN IF NOT EXISTS fecha_insal                   DATE,
  ADD COLUMN IF NOT EXISTS ifacs                         VARCHAR(200),
  ADD COLUMN IF NOT EXISTS insal                         VARCHAR(200),
  ADD COLUMN IF NOT EXISTS insal_aceptado                BOOLEAN,
  ADD COLUMN IF NOT EXISTS insal_rechazados              TEXT[] NOT NULL DEFAULT '{}',
  -- Designación
  ADD COLUMN IF NOT EXISTS ee_designacion                VARCHAR(150),
  ADD COLUMN IF NOT EXISTS carga_documentacion           BOOLEAN,
  ADD COLUMN IF NOT EXISTS fecha_apto_medico             DATE,
  ADD COLUMN IF NOT EXISTS fecha_ite                     DATE,
  ADD COLUMN IF NOT EXISTS proyecto_resolucion           BOOLEAN,
  ADD COLUMN IF NOT EXISTS reso_a_la_firma               BOOLEAN,
  ADD COLUMN IF NOT EXISTS resolucion_designacion        VARCHAR(100),
  ADD COLUMN IF NOT EXISTS fecha_resolucion              DATE,
  ADD COLUMN IF NOT EXISTS cargo_sial                    VARCHAR(50),
  ADD COLUMN IF NOT EXISTS persona_designada_id          UUID,
  ADD COLUMN IF NOT EXISTS designado_ref_cuil            VARCHAR(11),
  ADD COLUMN IF NOT EXISTS designado_ref_nombre          VARCHAR(200),
  ADD COLUMN IF NOT EXISTS designado_ref_id_sial_rol     VARCHAR(50),
  -- Desierto
  ADD COLUMN IF NOT EXISTS dispo_desierta                VARCHAR(50),
  ADD COLUMN IF NOT EXISTS fecha_dispo_desierta          DATE,
  -- Validación / suspensión
  ADD COLUMN IF NOT EXISTS suspendido                    BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS validado                      BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS validado_at                   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS validado_id_sial_rol          VARCHAR(50),
  -- Salto OM
  ADD COLUMN IF NOT EXISTS salto_om_at                   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS salto_om_integrante_id        UUID,
  -- Inscripto reservado (1:1 → dim_inscripto_cph, se agrega FK después)
  ADD COLUMN IF NOT EXISTS inscripto_reservado_id        UUID UNIQUE;

-- =============================================================================
-- 5. Expandir dim_concurso_ceetps
-- =============================================================================
ALTER TABLE dim_concurso_ceetps
  -- Puesto solicitado
  ADD COLUMN IF NOT EXISTS puesto_solicitado             VARCHAR(200),
  ADD COLUMN IF NOT EXISTS puesto_cargo_solicitado_id    UUID,
  ADD COLUMN IF NOT EXISTS cambio_especialidad           BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS doc_cambio_especialidad       VARCHAR(500),
  ADD COLUMN IF NOT EXISTS tipificador_origen            VARCHAR(200),
  -- Llamado
  ADD COLUMN IF NOT EXISTS dispo_llamado                 VARCHAR(500),
  ADD COLUMN IF NOT EXISTS carga_horaria                 SMALLINT,
  ADD COLUMN IF NOT EXISTS apertura_2x18                 BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS informe_apertura              VARCHAR(150),
  ADD COLUMN IF NOT EXISTS expediente_concurso_2         VARCHAR(150),
  ADD COLUMN IF NOT EXISTS cantidad_cargos               INT NOT NULL DEFAULT 1,
  -- IFACS / INSAL
  ADD COLUMN IF NOT EXISTS fecha_ifacs                   DATE,
  ADD COLUMN IF NOT EXISTS fecha_insal                   DATE,
  -- Designación
  ADD COLUMN IF NOT EXISTS expediente_designacion        VARCHAR(150),
  ADD COLUMN IF NOT EXISTS dispo_designacion             VARCHAR(500),
  ADD COLUMN IF NOT EXISTS resolucion_designacion        VARCHAR(500),
  ADD COLUMN IF NOT EXISTS persona_designada_id          UUID,
  ADD COLUMN IF NOT EXISTS puesto_designado              VARCHAR(150),
  ADD COLUMN IF NOT EXISTS estado_apto                   VARCHAR(100),
  ADD COLUMN IF NOT EXISTS numero_apto_medico            VARCHAR(100),
  ADD COLUMN IF NOT EXISTS fecha_proyecto_dispo          DATE,
  ADD COLUMN IF NOT EXISTS alta_sial                     BOOLEAN,
  ADD COLUMN IF NOT EXISTS codigo_sial                   VARCHAR(100);

-- =============================================================================
-- 6. Nuevas tablas satélite
-- =============================================================================

CREATE TABLE IF NOT EXISTS dim_concurso_desierto (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  concurso_id           UUID        NOT NULL REFERENCES dim_concurso(id) ON DELETE CASCADE,
  nro_ronda             INT         NOT NULL,
  dispo_desierta        VARCHAR(50) NOT NULL,
  fecha_dispo_desierta  DATE        NOT NULL,
  sorteo_jurado         DATE,
  disposicion           VARCHAR(100),
  fecha_insc_desde      DATE,
  fecha_insc_hasta      DATE,
  fecha_examen          DATE,
  fecha_orden_merito    DATE,
  q_inscriptos          INT,
  ee_designacion        VARCHAR(150),
  carga_documentacion   BOOLEAN,
  fecha_apto_medico     DATE,
  fecha_ite             DATE,
  proyecto_resolucion   BOOLEAN,
  reso_a_la_firma       BOOLEAN,
  resolucion_designacion VARCHAR(100),
  fecha_resolucion      DATE,
  cargo_sial            VARCHAR(50),
  observaciones         TEXT,
  registrado_por_id     UUID        REFERENCES dim_usuarios(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dim_concurso_desierto_concurso ON dim_concurso_desierto(concurso_id);

CREATE TABLE IF NOT EXISTS dim_sorteo_jurado_cph (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  concurso_id      UUID        NOT NULL REFERENCES dim_concurso(id) ON DELETE CASCADE,
  fecha_sorteo     DATE        NOT NULL,
  semilla          VARCHAR(64) NOT NULL,
  criterios        JSONB       NOT NULL,
  ambito           VARCHAR(20) NOT NULL,
  observaciones    TEXT,
  confirmado       BOOLEAN     NOT NULL DEFAULT false,
  confirmado_at    TIMESTAMPTZ,
  confirmado_por_id UUID       REFERENCES dim_usuarios(id),
  generado_por_id  UUID        REFERENCES dim_usuarios(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dim_sorteo_jurado_cph_concurso ON dim_sorteo_jurado_cph(concurso_id);

CREATE TABLE IF NOT EXISTS dim_miembro_jurado_cph (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  sorteo_id           UUID        NOT NULL REFERENCES dim_sorteo_jurado_cph(id) ON DELETE CASCADE,
  persona_id          UUID        REFERENCES personas(id),
  rol                 VARCHAR(10) NOT NULL,
  orden               INT         NOT NULL,
  apellido_nombre     VARCHAR(200) NOT NULL,
  cuil                VARCHAR(11) NOT NULL,
  hospital_id         UUID,
  hospital_nombre     VARCHAR(200),
  puesto              VARCHAR(200),
  reparticion         VARCHAR(200),
  especialidad        VARCHAR(200),
  ambito              VARCHAR(20) NOT NULL,
  regla_aplicada      INT,
  cumple_especialidad BOOLEAN     NOT NULL DEFAULT false,
  es_conduccion       BOOLEAN     NOT NULL DEFAULT false,
  antiguedad_anios    INT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dim_miembro_jurado_cph_sorteo ON dim_miembro_jurado_cph(sorteo_id);

CREATE TABLE IF NOT EXISTS dim_miembro_jurado_ceetps (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  concurso_id     UUID        NOT NULL REFERENCES dim_concurso(id) ON DELETE CASCADE,
  persona_id      UUID        REFERENCES personas(id),
  rol             VARCHAR(10) NOT NULL,
  orden           INT         NOT NULL,
  apellido_nombre VARCHAR(200) NOT NULL,
  cuil            VARCHAR(11) NOT NULL,
  especialidad    VARCHAR(200),
  observaciones   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dim_miembro_jurado_ceetps_concurso ON dim_miembro_jurado_ceetps(concurso_id);

CREATE TABLE IF NOT EXISTS dim_inscripto_cph (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  concurso_id      UUID        NOT NULL REFERENCES dim_concurso(id) ON DELETE CASCADE,
  persona_id       UUID        REFERENCES personas(id),
  apellido         VARCHAR(120) NOT NULL,
  nombre           VARCHAR(120) NOT NULL,
  dni              VARCHAR(20),
  cuil             VARCHAR(20),
  sexo             VARCHAR(4),
  fecha_nacimiento DATE,
  nacionalidad     VARCHAR(80),
  telefono         VARCHAR(40),
  email            VARCHAR(200),
  titulo           VARCHAR(200),
  matricula        VARCHAR(80),
  especialidad     VARCHAR(200),
  presento_examen  BOOLEAN     NOT NULL DEFAULT false,
  nota             FLOAT,
  orden_merito     INT,
  observaciones    TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dim_inscripto_cph_concurso ON dim_inscripto_cph(concurso_id);
CREATE INDEX IF NOT EXISTS idx_dim_inscripto_cph_cuil     ON dim_inscripto_cph(cuil);
CREATE INDEX IF NOT EXISTS idx_dim_inscripto_cph_persona  ON dim_inscripto_cph(persona_id);

CREATE TABLE IF NOT EXISTS dim_inscripto_ceetps (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  concurso_id      UUID        NOT NULL REFERENCES dim_concurso(id) ON DELETE CASCADE,
  persona_id       UUID        REFERENCES personas(id),
  apellido         VARCHAR(120) NOT NULL,
  nombre           VARCHAR(120) NOT NULL,
  dni              VARCHAR(20),
  cuil             VARCHAR(20),
  sexo             VARCHAR(4),
  fecha_nacimiento DATE,
  nacionalidad     VARCHAR(80),
  telefono         VARCHAR(40),
  email            VARCHAR(200),
  titulo           VARCHAR(200),
  matricula        VARCHAR(80),
  especialidad     VARCHAR(200),
  presento_examen  BOOLEAN     NOT NULL DEFAULT false,
  nota             FLOAT,
  orden_merito     INT,
  observaciones    TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dim_inscripto_ceetps_concurso ON dim_inscripto_ceetps(concurso_id);
CREATE INDEX IF NOT EXISTS idx_dim_inscripto_ceetps_cuil     ON dim_inscripto_ceetps(cuil);
CREATE INDEX IF NOT EXISTS idx_dim_inscripto_ceetps_persona  ON dim_inscripto_ceetps(persona_id);

CREATE TABLE IF NOT EXISTS dim_orden_merito_cph (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  concurso_id      UUID        NOT NULL REFERENCES dim_concurso(id),
  especialidad     VARCHAR(200) NOT NULL,
  puesto           VARCHAR(200),
  expediente       VARCHAR(200),
  fecha_publicacion DATE        NOT NULL,
  fecha_vencimiento DATE        NOT NULL,
  fecha_prorroga   DATE,
  estado           "DimEstadoOrdenMerito" NOT NULL DEFAULT 'vigente',
  observaciones    TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dim_om_cph_concurso    ON dim_orden_merito_cph(concurso_id);
CREATE INDEX IF NOT EXISTS idx_dim_om_cph_esp_estado  ON dim_orden_merito_cph(especialidad, estado);

CREATE TABLE IF NOT EXISTS dim_orden_merito_integrante_cph (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  orden_merito_id      UUID        NOT NULL REFERENCES dim_orden_merito_cph(id) ON DELETE CASCADE,
  persona_id           UUID        REFERENCES personas(id),
  cuil                 VARCHAR(11) NOT NULL,
  apellido_nombre      VARCHAR(200) NOT NULL,
  especialidad         VARCHAR(200),
  posicion             INT         NOT NULL,
  designado            BOOLEAN     NOT NULL DEFAULT false,
  concurso_designado_id UUID       REFERENCES dim_concurso(id),
  anulado              BOOLEAN     NOT NULL DEFAULT false,
  motivo_anulado       VARCHAR(300),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (orden_merito_id, posicion),
  UNIQUE (orden_merito_id, cuil)
);
CREATE INDEX IF NOT EXISTS idx_dim_om_int_cph_cuil ON dim_orden_merito_integrante_cph(cuil);

CREATE TABLE IF NOT EXISTS dim_orden_merito_ceetps (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  concurso_id      UUID        NOT NULL REFERENCES dim_concurso(id),
  especialidad     VARCHAR(200) NOT NULL,
  puesto           VARCHAR(200),
  expediente       VARCHAR(200),
  fecha_publicacion DATE        NOT NULL,
  fecha_vencimiento DATE        NOT NULL,
  fecha_prorroga   DATE,
  estado           "DimEstadoOrdenMerito" NOT NULL DEFAULT 'vigente',
  observaciones    TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dim_om_ceetps_concurso   ON dim_orden_merito_ceetps(concurso_id);
CREATE INDEX IF NOT EXISTS idx_dim_om_ceetps_esp_estado ON dim_orden_merito_ceetps(especialidad, estado);

CREATE TABLE IF NOT EXISTS dim_orden_merito_integrante_ceetps (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  orden_merito_id      UUID        NOT NULL REFERENCES dim_orden_merito_ceetps(id) ON DELETE CASCADE,
  persona_id           UUID        REFERENCES personas(id),
  cuil                 VARCHAR(11) NOT NULL,
  apellido_nombre      VARCHAR(200) NOT NULL,
  especialidad         VARCHAR(200),
  posicion             INT         NOT NULL,
  designado            BOOLEAN     NOT NULL DEFAULT false,
  concurso_designado_id UUID       REFERENCES dim_concurso(id),
  anulado              BOOLEAN     NOT NULL DEFAULT false,
  motivo_anulado       VARCHAR(300),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (orden_merito_id, posicion),
  UNIQUE (orden_merito_id, cuil)
);
CREATE INDEX IF NOT EXISTS idx_dim_om_int_ceetps_cuil ON dim_orden_merito_integrante_ceetps(cuil);

-- =============================================================================
-- 7. FK diferidas (dependen de tablas creadas arriba)
-- =============================================================================
ALTER TABLE dim_concurso_cph
  ADD CONSTRAINT fk_dim_cph_inscripto_reservado
    FOREIGN KEY (inscripto_reservado_id) REFERENCES dim_inscripto_cph(id),
  ADD CONSTRAINT fk_dim_cph_salto_om_integrante
    FOREIGN KEY (salto_om_integrante_id) REFERENCES dim_orden_merito_integrante_cph(id),
  ADD CONSTRAINT fk_dim_cph_persona_designada
    FOREIGN KEY (persona_designada_id) REFERENCES personas(id),
  ADD CONSTRAINT fk_dim_cph_puesto_cargo
    FOREIGN KEY (puesto_cargo_solicitado_id) REFERENCES puestos_cargo(id),
  ADD CONSTRAINT fk_dim_cph_codigo_registro
    FOREIGN KEY (codigo_registro_solicitado_id) REFERENCES codigos_registro(id);

ALTER TABLE dim_concurso_ceetps
  ADD CONSTRAINT fk_dim_ceetps_persona_designada
    FOREIGN KEY (persona_designada_id) REFERENCES personas(id),
  ADD CONSTRAINT fk_dim_ceetps_puesto_cargo
    FOREIGN KEY (puesto_cargo_solicitado_id) REFERENCES puestos_cargo(id);
