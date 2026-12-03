-- D2: repartición asignada a un cargo de estructura/conducción (operación Editar Estructura).
-- NO aplicada. Una fila por cargo (se pisa, no es historial). Sin FKs, como el resto de dim_*.
CREATE TABLE IF NOT EXISTS "dim_cargos_reparticion" (
  "codigo_cargo" VARCHAR(30) NOT NULL,
  "codigo_reparticion" VARCHAR(20) NOT NULL,
  "asignado_por_id" UUID,
  "asignado_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "dim_cargos_reparticion_pkey" PRIMARY KEY ("codigo_cargo")
);
