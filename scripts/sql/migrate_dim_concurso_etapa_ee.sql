-- Migración: dim_concurso gana etapa + ee_baja + ee_creacion
--            dim_concurso_cph pierde ee_baja + sub_estado_3
--            dim_concurso_ceetps pierde ee_baja

BEGIN;

-- 1. Agregar columnas nuevas al padre
ALTER TABLE dim_concurso
  ADD COLUMN IF NOT EXISTS etapa       SMALLINT,
  ADD COLUMN IF NOT EXISTS ee_baja     VARCHAR(150),
  ADD COLUMN IF NOT EXISTS ee_creacion VARCHAR(150);

-- 2. Migrar ee_baja desde los hijos al padre
UPDATE dim_concurso dc
SET ee_baja = cph.ee_baja
FROM dim_concurso_cph cph
WHERE cph.concurso_id = dc.id
  AND cph.ee_baja IS NOT NULL;

UPDATE dim_concurso dc
SET ee_baja = ceetps.ee_baja
FROM dim_concurso_ceetps ceetps
WHERE ceetps.concurso_id = dc.id
  AND ceetps.ee_baja IS NOT NULL
  AND dc.ee_baja IS NULL;

-- 3. Índice en etapa
CREATE INDEX IF NOT EXISTS dim_concurso_etapa_idx ON dim_concurso (etapa);

-- 4. Eliminar columnas de los hijos
ALTER TABLE dim_concurso_cph
  DROP COLUMN IF EXISTS ee_baja,
  DROP COLUMN IF EXISTS sub_estado_3;

ALTER TABLE dim_concurso_ceetps
  DROP COLUMN IF EXISTS ee_baja;

COMMIT;
