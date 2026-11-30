-- Rename solicitudes_alta → dim_solicitudes_alta
ALTER TABLE "solicitudes_alta" RENAME TO "dim_solicitudes_alta";

-- Rename autorizaciones → dim_autorizaciones
ALTER TABLE "autorizaciones" RENAME TO "dim_autorizaciones";

-- Rename etiquetas_solicitud_alta → dim_etiquetas_solicitud_alta
ALTER TABLE "etiquetas_solicitud_alta" RENAME TO "dim_etiquetas_solicitud_alta";

-- Rename indexes for solicitudes_alta
ALTER INDEX IF EXISTS "solicitudes_alta_hospital_id_idx" RENAME TO "dim_solicitudes_alta_hospital_id_idx";
ALTER INDEX IF EXISTS "solicitudes_alta_estado_idx" RENAME TO "dim_solicitudes_alta_estado_idx";
ALTER INDEX IF EXISTS "solicitudes_alta_puesto_cargo_id_idx" RENAME TO "dim_solicitudes_alta_puesto_cargo_id_idx";

-- Rename indexes for autorizaciones
ALTER INDEX IF EXISTS "autorizaciones_referencia_id_idx" RENAME TO "dim_autorizaciones_referencia_id_idx";
ALTER INDEX IF EXISTS "autorizaciones_resolver_por_rol_slug_estado_idx" RENAME TO "dim_autorizaciones_resolver_por_rol_slug_estado_idx";
