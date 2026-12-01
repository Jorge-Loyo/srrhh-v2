-- X-5: carrera declarada en la transferencia (define el formato del código de cargo)
ALTER TABLE dim_transferencias_declaradas ADD COLUMN IF NOT EXISTS codigo_registro VARCHAR(10);
