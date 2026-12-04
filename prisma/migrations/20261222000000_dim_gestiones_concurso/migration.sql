-- Documentos de inicio de concursos: gestiones hechas desde el sistema que inician un concurso.
-- NO aplicada: se aplica con OK de Jorge. Sin backfill: la tabla nace vacía.
-- Los únicos de concurso_id y solicitud_alta_id admiten NULL repetidos (equivalen a únicos parciales WHERE NOT NULL).
DO $$ BEGIN
  CREATE TYPE "DimTipoGestionConcurso" AS ENUM ('alta_por_baja', 'ampliacion', 'retencion_de_cargo', 'cobertura_dotacion');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE IF NOT EXISTS "dim_gestiones_concurso" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tipo" "DimTipoGestionConcurso" NOT NULL,
  "usuario_id" UUID,
  "codigo_cargo" VARCHAR(30),
  "efector" VARCHAR(20) NOT NULL,
  "codigo_registro" VARCHAR(10),
  "puesto" VARCHAR(200),
  "especialidad" VARCHAR(200),
  "documento_origen" VARCHAR(500),
  "cantidad" INTEGER NOT NULL DEFAULT 1,
  "concurso_id" UUID,
  "solicitud_alta_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "dim_gestiones_concurso_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "dim_gestiones_concurso_concurso_id_key" ON "dim_gestiones_concurso"("concurso_id");
CREATE UNIQUE INDEX IF NOT EXISTS "dim_gestiones_concurso_solicitud_alta_id_key" ON "dim_gestiones_concurso"("solicitud_alta_id");
CREATE INDEX IF NOT EXISTS "dim_gestiones_concurso_created_at_idx" ON "dim_gestiones_concurso"("created_at" DESC);
CREATE INDEX IF NOT EXISTS "dim_gestiones_concurso_efector_codigo_registro_idx" ON "dim_gestiones_concurso"("efector", "codigo_registro");
CREATE INDEX IF NOT EXISTS "dim_gestiones_concurso_tipo_idx" ON "dim_gestiones_concurso"("tipo");
DO $$ BEGIN
  ALTER TABLE "dim_gestiones_concurso" ADD CONSTRAINT "dim_gestiones_concurso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "dim_usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "dim_gestiones_concurso" ADD CONSTRAINT "dim_gestiones_concurso_efector_fkey" FOREIGN KEY ("efector") REFERENCES "dim_efectores"("sigla") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "dim_gestiones_concurso" ADD CONSTRAINT "dim_gestiones_concurso_codigo_registro_fkey" FOREIGN KEY ("codigo_registro") REFERENCES "dim_carreras"("codigo_registro") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "dim_gestiones_concurso" ADD CONSTRAINT "dim_gestiones_concurso_concurso_id_fkey" FOREIGN KEY ("concurso_id") REFERENCES "dim_concurso"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "dim_gestiones_concurso" ADD CONSTRAINT "dim_gestiones_concurso_solicitud_alta_id_fkey" FOREIGN KEY ("solicitud_alta_id") REFERENCES "dim_solicitudes_alta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
