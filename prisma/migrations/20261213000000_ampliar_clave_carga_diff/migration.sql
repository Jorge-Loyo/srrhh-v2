-- La columna `clave` en dim_carga_diffs era VARCHAR(50), insuficiente para
-- claves compuestas de ocupacion_pou: "SIGLA|PERFIL|ESPECIALIDAD" puede
-- superar los 50 caracteres con especialidades largas.
ALTER TABLE "dim_carga_diffs" ALTER COLUMN "clave" TYPE VARCHAR(200);
