-- Un código de cargo nunca es solo el número de la carrera ("37", "87"...). Lo cargó por error un script
-- de importación inicial (sync-cargos-msgc/_importar-faltantes-dim-actividad-hechos.ts, ya borrado).
-- Los datos se limpiaron el 2026-12-04; desde ahora la base rechaza cualquier fila nueva o modificada así.
ALTER TABLE "dim_actividad_hechos" ADD CONSTRAINT "dim_actividad_hechos_codigo_cargo_no_carrera"
  CHECK ("codigo_cargo" IS NULL OR "codigo_cargo" !~ '^[0-9]{1,3}$');
ALTER TABLE "dim_cargos" ADD CONSTRAINT "dim_cargos_codigo_cargo_no_carrera"
  CHECK ("codigo_cargo" !~ '^[0-9]{1,3}$');
