-- Un solo concurso abierto (no_iniciado, autorizado, activo) por cargo. Los 37 pares CEETPS ENF se
-- resolvieron el 2026-12-04 (cada concurso con su cargo ENF-ATP). El bloque DO aborta si vuelve a haber duplicados.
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
