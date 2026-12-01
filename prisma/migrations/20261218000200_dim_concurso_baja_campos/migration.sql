-- B-17: datos de la baja que carga el wizard Alta por Baja y que dim_concurso no tenia.
-- NO aplicada. Todas las columnas son nullable.
ALTER TABLE "dim_concurso" ADD COLUMN IF NOT EXISTS "doc_respaldatoria" VARCHAR(500);
ALTER TABLE "dim_concurso" ADD COLUMN IF NOT EXISTS "fecha_pase_paralelo" DATE;
ALTER TABLE "dim_concurso" ADD COLUMN IF NOT EXISTS "partida_presupuestaria" VARCHAR(100);
ALTER TABLE "dim_concurso" ADD COLUMN IF NOT EXISTS "carga_horaria" SMALLINT;
ALTER TABLE "dim_concurso" ADD COLUMN IF NOT EXISTS "tipo_baja" VARCHAR(100);
