-- Agrega FK nullable archivo_carga_id en dim_carga_diffs
-- Permite saber qué archivo originó cada diff (cargos_salud vs bajas_salud)
-- Retrocompatible: filas existentes quedan con NULL

ALTER TABLE dim_carga_diffs
  ADD COLUMN archivo_carga_id UUID REFERENCES dim_carga_archivos(id) ON DELETE SET NULL;

CREATE INDEX idx_dim_carga_diffs_archivo_carga_id ON dim_carga_diffs(archivo_carga_id);
