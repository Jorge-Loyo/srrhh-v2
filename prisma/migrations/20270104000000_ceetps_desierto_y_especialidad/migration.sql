-- CEETPS: Declarar desierto y Cambio de especialidad como en CPH (21/12/2026). Solo aditiva.
ALTER TABLE "dim_concurso_ceetps"
  ADD COLUMN "especialidad_solicitada" VARCHAR(200),
  ADD COLUMN "motivo_cambio_especialidad" TEXT;

-- Archivo de rondas desiertas: "datos" guarda lo que no tiene columna propia (jurado e inscriptos de CEETPS).
ALTER TABLE "dim_concurso_desierto"
  ADD COLUMN "datos" JSONB,
  ALTER COLUMN "disposicion" TYPE VARCHAR(500),
  ALTER COLUMN "resolucion_designacion" TYPE VARCHAR(500),
  ALTER COLUMN "cargo_sial" TYPE VARCHAR(100);
