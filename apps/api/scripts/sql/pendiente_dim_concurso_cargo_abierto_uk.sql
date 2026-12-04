-- PENDIENTE (no es una migración de Prisma): aplicar a mano con psql cuando no queden cargos con dos concursos
-- abiertos (hoy los 37 pares CEETPS ENF). Moverla antes a prisma/migrations rompería prisma migrate deploy.
-- NO APLICAR todavía: hay 37 cargos CEETPS ENF con 2 concursos abiertos (la división 1 -> 2 de la
-- sección 8.4 del diseño). Se aplica recién cuando se resuelvan. La regla ya la cumple el servicio
-- (etapa 1, un solo concurso abierto por cargo); este índice es la red de seguridad en la base.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM dim_concurso
    WHERE codigo_cargo IS NOT NULL AND estado IN ('no_iniciado','autorizado','activo')
    GROUP BY codigo_cargo HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Hay cargos con más de un concurso abierto: resolverlos antes de crear dim_concurso_cargo_abierto_uk';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS dim_concurso_cargo_abierto_uk
  ON dim_concurso (codigo_cargo)
  WHERE codigo_cargo IS NOT NULL AND estado IN ('no_iniciado','autorizado','activo');
