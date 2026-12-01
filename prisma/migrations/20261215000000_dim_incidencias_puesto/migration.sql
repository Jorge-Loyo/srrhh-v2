-- El modelo DimIncidencia declara `puesto` (VARCHAR 200) pero ninguna migración creó la columna:
-- GET /dim-incidencias daba 500 ("The column dim_incidencias.puesto does not exist").
ALTER TABLE "dim_incidencias" ADD COLUMN IF NOT EXISTS "puesto" VARCHAR(200);
