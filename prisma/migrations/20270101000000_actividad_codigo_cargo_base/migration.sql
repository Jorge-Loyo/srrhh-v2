-- Jefaturas ENF-J / TEC-J / SGAII-J: cargo base que el jefe tuvo adentro durante la actividad. El vínculo vivo sigue en
-- dim_ceetps_jefatura_base; esta columna conserva la historia (la persona muestra los dos cargos aun después de la baja).
ALTER TABLE "dim_actividad_hechos" ADD COLUMN IF NOT EXISTS "codigo_cargo_base" VARCHAR(30);

-- Las jefaturas ocupadas hoy toman su base del vínculo.
UPDATE "dim_actividad_hechos" a SET "codigo_cargo_base" = v."codigo_base"
FROM "dim_ceetps_jefatura_base" v
WHERE v."codigo_jefatura" = a."codigo_cargo" AND a."fecha_hasta" IS NULL AND a."codigo_cargo_base" IS NULL;
