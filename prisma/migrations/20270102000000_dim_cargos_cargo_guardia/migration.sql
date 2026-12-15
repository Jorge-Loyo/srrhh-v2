-- Suplente de guardia (carrera 23, SG-*): el cargo de guardia CPH-G del que es suplente. Un cargo de guardia tiene a
-- lo sumo un suplente (índice único).
ALTER TABLE "dim_cargos" ADD COLUMN IF NOT EXISTS "cargo_guardia_codigo" VARCHAR(30);
CREATE UNIQUE INDEX IF NOT EXISTS "dim_cargos_cargo_guardia_codigo_key" ON "dim_cargos" ("cargo_guardia_codigo") WHERE "cargo_guardia_codigo" IS NOT NULL;
