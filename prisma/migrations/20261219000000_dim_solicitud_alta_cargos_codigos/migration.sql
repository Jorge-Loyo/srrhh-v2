-- D2: códigos de dim_cargos creados al aprobar una solicitud de alta / operación sobre un cargo.
-- (cargos_creados_ids es uuid[] y no admite códigos de dim_cargos.)
-- NO aplicada. Columna con default '{}', sin FKs.
ALTER TABLE "dim_solicitudes_alta" ADD COLUMN IF NOT EXISTS "cargos_creados_codigos" TEXT[] NOT NULL DEFAULT '{}';
