-- Documentos (Informe GEDO) de solicitud de cargos por expediente de Alta de cargos (28/12/2026). Solo aditiva.
-- Un expediente puede dividirse en varios documentos; cada uno guarda qué solicitudes toma y con qué cantidad.
CREATE TABLE "dim_solicitudes_alta_documento" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "expediente" VARCHAR(150) NOT NULL,
    "numero" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "contenido" JSONB,
    "creado_por_id" UUID,
    "editado_por_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dim_solicitudes_alta_documento_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "dim_solicitudes_alta_documento_expediente_numero_key" ON "dim_solicitudes_alta_documento"("expediente", "numero");
