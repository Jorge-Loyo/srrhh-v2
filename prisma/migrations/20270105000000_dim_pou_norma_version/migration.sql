-- Norma POU por versiones (resolución + Anexo I) y acciones de modificación sobre cargos (28/12/2026). Solo aditiva.
-- Diseño: Doc/Planificacion/Sprints/PLAN_MODIFICACION_NORMA_POU.md
-- CreateTable
CREATE TABLE "dim_pou_norma_version" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "numero" INTEGER NOT NULL,
    "estado" VARCHAR(20) NOT NULL,
    "resolucion" VARCHAR(100),
    "resolucion_gedo" VARCHAR(100),
    "anexo_if" VARCHAR(100),
    "expediente" VARCHAR(150),
    "fecha_resolucion" DATE,
    "vigente_desde" DATE,
    "observaciones" TEXT,
    "base_version_id" UUID,
    "creado_por_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dim_pou_norma_version_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "dim_pou_norma_fila" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version_id" UUID NOT NULL,
    "sigla" VARCHAR(20) NOT NULL,
    "grupo" VARCHAR(60) NOT NULL,
    "nombre_hospital" VARCHAR(200) NOT NULL,
    "orden_hospital" INTEGER NOT NULL,
    "perfil" VARCHAR(100) NOT NULL,
    "especialidad" VARCHAR(200) NOT NULL,
    "perfil_pou" VARCHAR(100) NOT NULL,
    "especialidad_pou" VARCHAR(200) NOT NULL,
    "dotacion_diaria" INTEGER NOT NULL DEFAULT 0,
    "dotacion_semanal" INTEGER NOT NULL DEFAULT 0,
    "orden" INTEGER NOT NULL,

    CONSTRAINT "dim_pou_norma_fila_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "dim_pou_norma_accion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "codigo_cargo" VARCHAR(50),
    "sigla_origen" VARCHAR(20),
    "perfil_pou_origen" VARCHAR(100),
    "especialidad_pou_origen" VARCHAR(200),
    "sigla_destino" VARCHAR(20),
    "perfil_pou_destino" VARCHAR(100),
    "especialidad_pou_destino" VARCHAR(200),
    "cantidad" INTEGER NOT NULL DEFAULT 1,
    "codigos_creados" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "aplicado_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dim_pou_norma_accion_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE UNIQUE INDEX "dim_pou_norma_version_numero_key" ON "dim_pou_norma_version"("numero");
-- CreateIndex
CREATE INDEX "dim_pou_norma_version_estado_idx" ON "dim_pou_norma_version"("estado");
-- CreateIndex
CREATE INDEX "dim_pou_norma_fila_sigla_idx" ON "dim_pou_norma_fila"("sigla");
-- CreateIndex
CREATE UNIQUE INDEX "dim_pou_norma_fila_version_id_sigla_perfil_pou_especialidad_key" ON "dim_pou_norma_fila"("version_id", "sigla", "perfil_pou", "especialidad_pou");
-- CreateIndex
CREATE INDEX "dim_pou_norma_accion_version_id_idx" ON "dim_pou_norma_accion"("version_id");
-- CreateIndex
CREATE INDEX "dim_pou_norma_accion_codigo_cargo_idx" ON "dim_pou_norma_accion"("codigo_cargo");
-- AddForeignKey
ALTER TABLE "dim_pou_norma_version" ADD CONSTRAINT "dim_pou_norma_version_base_version_id_fkey" FOREIGN KEY ("base_version_id") REFERENCES "dim_pou_norma_version"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "dim_pou_norma_fila" ADD CONSTRAINT "dim_pou_norma_fila_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "dim_pou_norma_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "dim_pou_norma_fila" ADD CONSTRAINT "dim_pou_norma_fila_sigla_fkey" FOREIGN KEY ("sigla") REFERENCES "dim_efectores"("sigla") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "dim_pou_norma_accion" ADD CONSTRAINT "dim_pou_norma_accion_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "dim_pou_norma_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;
