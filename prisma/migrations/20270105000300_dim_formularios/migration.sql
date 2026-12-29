-- Formularios de consulta respondidos por link público (29/12/2026). Solo aditiva.
-- El link lleva un token que se genera acá (no queda en el repositorio). Las respuestas
-- se ven desde Importación → Consultas, con el permiso actualizadores/ver.
CREATE TABLE "dim_formulario" (
    "slug" VARCHAR(80) NOT NULL,
    "titulo" VARCHAR(300) NOT NULL,
    "token" VARCHAR(100) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dim_formulario_pkey" PRIMARY KEY ("slug")
);
CREATE TABLE "dim_formulario_respuesta" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "formulario_slug" VARCHAR(80) NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "fecha_respuesta" DATE NOT NULL,
    "respuestas" JSONB NOT NULL,
    "archivo_nombre" VARCHAR(255),
    "archivo_tipo" VARCHAR(150),
    "archivo_datos" BYTEA,
    "ip" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dim_formulario_respuesta_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dim_formulario_respuesta_formulario_slug_fkey" FOREIGN KEY ("formulario_slug") REFERENCES "dim_formulario"("slug") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "dim_formulario_respuesta_formulario_slug_idx" ON "dim_formulario_respuesta"("formulario_slug", "created_at");
INSERT INTO "dim_formulario" ("slug", "titulo", "token") VALUES (
    'supervision-concursos-2026-12',
    'Consultas para Supervisión de Concursos – Carga 28/12/2026',
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);
