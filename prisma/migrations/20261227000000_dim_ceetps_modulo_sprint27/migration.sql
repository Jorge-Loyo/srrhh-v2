-- Módulo Concursos CEETPS (Sprint 27) sobre dim_*: agrega en dim_* lo que el módulo guardaba en
-- concursos_ceetps / inscriptos_ceetps / miembros_jurado_ceetps / designaciones_historial_ceetps.
-- Solo agrega: no borra, no renombra ni modifica columnas o datos existentes.
-- Las columnas nuevas quedan vacías o con su valor por defecto en las filas que ya existen.

-- 1. dim_concurso_ceetps: etapas 2 a 5 (20 columnas)
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS designado_ref_cuil         VARCHAR(11);
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS designado_ref_nombre       VARCHAR(200);
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS designado_ref_id_sial_rol  VARCHAR(50);
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS carga_documentacion        BOOLEAN;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS tramite_designacion        VARCHAR(10);
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS fecha_apto_medico          DATE;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS fecha_dispo_designacion    DATE;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS resolucion_convalidacion   VARCHAR(500);
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS proyecto_resolucion        BOOLEAN;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS reso_a_la_firma            BOOLEAN;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS fecha_resolucion           DATE;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS insal_aceptado             BOOLEAN;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS insal_rechazados           UUID[] DEFAULT ARRAY[]::UUID[];
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS inscripto_reservado_id     UUID;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS jurado_cant_titulares      INTEGER;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS jurado_cant_suplentes      INTEGER;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS puntaje_minimo_examen      DOUBLE PRECISION;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS puntaje_minimo_cv          DOUBLE PRECISION;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS puntaje_minimo_entrevista  DOUBLE PRECISION;
ALTER TABLE dim_concurso_ceetps ADD COLUMN IF NOT EXISTS cronograma                 JSONB NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dim_concurso_ceetps_inscripto_reservado_id_fkey') THEN
    ALTER TABLE dim_concurso_ceetps
      ADD CONSTRAINT dim_concurso_ceetps_inscripto_reservado_id_fkey
      FOREIGN KEY (inscripto_reservado_id) REFERENCES dim_inscripto_ceetps(id) ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 2. dim_inscripto_ceetps: pasos de la etapa 3 (9 columnas; la nota del examen usa la columna `nota` existente)
ALTER TABLE dim_inscripto_ceetps ADD COLUMN IF NOT EXISTS entrego_documentacion            BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE dim_inscripto_ceetps ADD COLUMN IF NOT EXISTS admitido                         BOOLEAN;
ALTER TABLE dim_inscripto_ceetps ADD COLUMN IF NOT EXISTS motivo_no_admision               TEXT;
ALTER TABLE dim_inscripto_ceetps ADD COLUMN IF NOT EXISTS reclamo_admisibilidad            BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE dim_inscripto_ceetps ADD COLUMN IF NOT EXISTS resultado_reclamo_admisibilidad  TEXT;
ALTER TABLE dim_inscripto_ceetps ADD COLUMN IF NOT EXISTS reclamo_examen                   BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE dim_inscripto_ceetps ADD COLUMN IF NOT EXISTS resultado_reclamo_examen         TEXT;
ALTER TABLE dim_inscripto_ceetps ADD COLUMN IF NOT EXISTS puntaje_cv                       DOUBLE PRECISION;
ALTER TABLE dim_inscripto_ceetps ADD COLUMN IF NOT EXISTS puntaje_entrevista               DOUBLE PRECISION;

-- 3. dim_miembro_jurado_ceetps: datos del jurado (2 columnas). No se repite a la persona: lo controla la API.
ALTER TABLE dim_miembro_jurado_ceetps ADD COLUMN IF NOT EXISTS hospital_nombre VARCHAR(200);
ALTER TABLE dim_miembro_jurado_ceetps ADD COLUMN IF NOT EXISTS puesto          VARCHAR(200);

-- 4. Historial de "no apto" de la etapa 5
CREATE TABLE IF NOT EXISTS dim_designacion_historial_ceetps (
  id               UUID         NOT NULL DEFAULT gen_random_uuid(),
  concurso_id      UUID         NOT NULL,
  inscripto_id     UUID,
  apellido_nombre  VARCHAR(200) NOT NULL,
  cuil             VARCHAR(20),
  motivo           VARCHAR(20)  NOT NULL,
  numero_nota      VARCHAR(100),
  datos            JSONB        NOT NULL DEFAULT '{}',
  created_at       TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT dim_designacion_historial_ceetps_pkey PRIMARY KEY (id),
  CONSTRAINT dim_designacion_historial_ceetps_concurso_id_fkey
    FOREIGN KEY (concurso_id) REFERENCES dim_concurso_ceetps(concurso_id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS dim_designacion_historial_ceetps_concurso_id_idx
  ON dim_designacion_historial_ceetps (concurso_id);
