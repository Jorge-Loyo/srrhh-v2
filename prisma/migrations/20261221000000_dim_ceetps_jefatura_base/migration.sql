-- Renumeración MSGC: vínculo jefatura <-> cargo base de los CEETPS con doble cargo.
-- NO aplicada: se aplica con OK de Jorge, antes del --apply de scripts/renumerar-msgc.ts.
-- La actividad abierta lleva el código de la jefatura; el cargo base queda Vigente + Ocupado y se vincula por esta tabla.
CREATE TABLE IF NOT EXISTS "dim_ceetps_jefatura_base" (
  "codigo_jefatura" VARCHAR(30) NOT NULL,
  "codigo_base" VARCHAR(30) NOT NULL,
  "id_sial_rol" VARCHAR(50) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "dim_ceetps_jefatura_base_pkey" PRIMARY KEY ("codigo_jefatura")
);
CREATE UNIQUE INDEX IF NOT EXISTS "dim_ceetps_jefatura_base_codigo_base_key" ON "dim_ceetps_jefatura_base"("codigo_base");
CREATE INDEX IF NOT EXISTS "dim_ceetps_jefatura_base_id_sial_rol_idx" ON "dim_ceetps_jefatura_base"("id_sial_rol");
