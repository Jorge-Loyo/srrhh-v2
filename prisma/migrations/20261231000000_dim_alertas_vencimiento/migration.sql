-- Alertas de vencimiento de puestos de conducción y estructura, configuradas por rol: avisan con una
-- notificación al rol cuando a un puesto le faltan esos días (o menos) para su fecha de fin.
CREATE TABLE IF NOT EXISTS "dim_alertas_vencimiento" (
  "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
  "rol_slug"      VARCHAR(40) NOT NULL,
  "dias"          INTEGER NOT NULL,
  "tipo"          VARCHAR(20),
  "efector"       VARCHAR(20),
  "activa"        BOOLEAN NOT NULL DEFAULT true,
  "created_by_id" UUID,
  "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "dim_alertas_vencimiento_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dim_alertas_vencimiento_rol_slug_fkey" FOREIGN KEY ("rol_slug") REFERENCES "roles"("slug") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "dim_alertas_vencimiento_dias_check" CHECK ("dias" BETWEEN 0 AND 730)
);
CREATE INDEX IF NOT EXISTS "dim_alertas_vencimiento_rol_slug_idx" ON "dim_alertas_vencimiento" ("rol_slug");
ALTER TYPE "TipoNotificacion" ADD VALUE IF NOT EXISTS 'vencimiento_puesto';
-- Las pestañas de la página de Bajas vieja ya no existen.
DELETE FROM "permisos" WHERE "modulo" = 'bajas' AND "accion" IN ('tab:bajas', 'tab:vinculaciones', 'tab:validacion');
