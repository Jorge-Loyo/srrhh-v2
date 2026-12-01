-- B-16: cadena de retención sobre dim_cargos / dim_actividad_hechos (reemplaza cargos/ocupaciones legacy).
-- NO aplicada. Todas las columnas son nullable (periodo_renovado con default false). Sin FKs.
ALTER TABLE "dim_cargos" ADD COLUMN IF NOT EXISTS "tipo_origen" VARCHAR(3);
ALTER TABLE "dim_cargos" ADD COLUMN IF NOT EXISTS "cargo_retenido_codigo" VARCHAR(30);
ALTER TABLE "dim_cargos" ADD COLUMN IF NOT EXISTS "cargo_base_codigo" VARCHAR(30);
ALTER TABLE "dim_cargos" ADD COLUMN IF NOT EXISTS "periodo_desde" DATE;
ALTER TABLE "dim_cargos" ADD COLUMN IF NOT EXISTS "periodo_hasta" DATE;
ALTER TABLE "dim_cargos" ADD COLUMN IF NOT EXISTS "periodo_renovado" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "dim_cargos" ADD COLUMN IF NOT EXISTS "fecha_renovacion" TIMESTAMPTZ(6);
ALTER TABLE "dim_cargos" ADD COLUMN IF NOT EXISTS "doc_renovacion" VARCHAR(500);
CREATE INDEX IF NOT EXISTS "dim_cargos_cargo_retenido_codigo_idx" ON "dim_cargos"("cargo_retenido_codigo");
CREATE INDEX IF NOT EXISTS "dim_cargos_cargo_base_codigo_idx" ON "dim_cargos"("cargo_base_codigo");

ALTER TABLE "dim_actividad_hechos" ADD COLUMN IF NOT EXISTS "sr_doc_respaldo" VARCHAR(500);
ALTER TABLE "dim_actividad_hechos" ADD COLUMN IF NOT EXISTS "sr_comentario" TEXT;
