-- Módulo Concursos CEETPS sobre dim_* (Doc/Planificacion/Sprints/CEETPS_MODULO_SOBRE_DIM.md, D2):
-- "Confirmar designación" pide la fecha de inicio. Antes se usaba para crear la ocupación; en dim la
-- ocupación sale de la carga semanal, así que la fecha se guarda en el concurso como dato informativo.
-- Solo agrega una columna (no borra, no renombra, no modifica datos).
ALTER TABLE "dim_concurso_ceetps" ADD COLUMN IF NOT EXISTS "designado_fecha_desde" DATE;
