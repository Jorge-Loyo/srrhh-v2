-- Etapa 1 del wizard de concursos sobre dim_*: la autorización guarda lo que se pidió
-- (cambios, transformación del cargo) para aplicarlo al aprobar el último paso. Aditiva.
ALTER TABLE dim_autorizaciones ADD COLUMN IF NOT EXISTS payload JSONB;
