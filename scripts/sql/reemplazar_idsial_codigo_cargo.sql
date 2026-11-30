-- Reemplazar id_sial_rol en dim_concurso.codigo_cargo por códigos normalizados
-- Preservar el id_sial_rol en dim_concurso_cph.cargo_sial

BEGIN;

-- ── 1. Guardar id_sial_rol en cargo_sial del hijo CPH ────────────────────────
UPDATE dim_concurso_cph h
SET cargo_sial = c.codigo_cargo
FROM dim_concurso c
WHERE h.concurso_id = c.id
  AND c.codigo_cargo ~ '^[0-9]'
  AND h.cargo_sial IS NULL;

-- ── 2. Nullear codigo_cargo con id_sial_rol ───────────────────────────────────
UPDATE dim_concurso
SET codigo_cargo = NULL
WHERE codigo_cargo ~ '^[0-9]';

-- ── 3. Generar códigos nuevos ─────────────────────────────────────────────────
DO $$
DECLARE
  max_cph_p     INT;
  max_cph_g     INT;
  max_cph_j_pof INT;
  max_cph_j_pou INT;
  max_enf       INT;
  max_enf_j     INT;
  max_tec       INT;
  max_tec_j     INT;
  max_sgaii     INT;
  max_sgaii_j   INT;
  max_eg        INT;
  rec           RECORD;
  nuevo_cod     TEXT;
BEGIN
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_cph_p     FROM dim_concurso WHERE codigo_cargo ~ '^CPH-P-[0-9]{6}$';
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_cph_g     FROM dim_concurso WHERE codigo_cargo ~ '^CPH-G-[0-9]{6}$';
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_cph_j_pof FROM dim_concurso WHERE codigo_cargo ~ '^CPH-J-POF-[0-9]{6}$';
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_cph_j_pou FROM dim_concurso WHERE codigo_cargo ~ '^CPH-J-POU-[0-9]{6}$';
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_enf       FROM dim_concurso WHERE codigo_cargo ~ '^ENF-[0-9]{6}$';
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_enf_j     FROM dim_concurso WHERE codigo_cargo ~ '^ENF-J-[0-9]{6}$';
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_tec       FROM dim_concurso WHERE codigo_cargo ~ '^TEC-[0-9]{6}$';
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_tec_j     FROM dim_concurso WHERE codigo_cargo ~ '^TEC-J-[0-9]{6}$';
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_sgaii     FROM dim_concurso WHERE codigo_cargo ~ '^SGAII-[0-9]{6}$';
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_sgaii_j   FROM dim_concurso WHERE codigo_cargo ~ '^SGAII-J-[0-9]{6}$';
  SELECT COALESCE(MAX(CAST(regexp_replace(codigo_cargo,'[^0-9]','','g') AS INT)),0) INTO max_eg        FROM dim_concurso WHERE codigo_cargo ~ '^EG-[0-9]{6}$';

  FOR rec IN
    SELECT c.id, c.codigo_registro, tc.tipo_cargo
    FROM dim_concurso c
    LEFT JOIN dim_tipos_cargos tc ON tc.id = c.tipo_cargo_id
    WHERE c.codigo_cargo IS NULL
    ORDER BY c.created_at
  LOOP
    CASE rec.codigo_registro
      WHEN '37' THEN
        IF rec.tipo_cargo = 'conduccion' THEN
          max_cph_j_pof := max_cph_j_pof + 1;
          nuevo_cod := 'CPH-J-POF-' || LPAD(max_cph_j_pof::text, 6, '0');
        ELSE
          max_cph_p := max_cph_p + 1;
          nuevo_cod := 'CPH-P-' || LPAD(max_cph_p::text, 6, '0');
        END IF;
      WHEN '87' THEN
        IF rec.tipo_cargo = 'conduccion' THEN
          max_enf_j := max_enf_j + 1;
          nuevo_cod := 'ENF-J-' || LPAD(max_enf_j::text, 6, '0');
        ELSE
          max_enf := max_enf + 1;
          nuevo_cod := 'ENF-' || LPAD(max_enf::text, 6, '0');
        END IF;
      WHEN '85' THEN
        IF rec.tipo_cargo = 'conduccion' THEN
          max_tec_j := max_tec_j + 1;
          nuevo_cod := 'TEC-J-' || LPAD(max_tec_j::text, 6, '0');
        ELSE
          max_tec := max_tec + 1;
          nuevo_cod := 'TEC-' || LPAD(max_tec::text, 6, '0');
        END IF;
      WHEN '83' THEN
        IF rec.tipo_cargo = 'conduccion' THEN
          max_sgaii_j := max_sgaii_j + 1;
          nuevo_cod := 'SGAII-J-' || LPAD(max_sgaii_j::text, 6, '0');
        ELSE
          max_sgaii := max_sgaii + 1;
          nuevo_cod := 'SGAII-' || LPAD(max_sgaii::text, 6, '0');
        END IF;
      ELSE
        max_eg := max_eg + 1;
        nuevo_cod := 'EG-' || LPAD(max_eg::text, 6, '0');
    END CASE;

    UPDATE dim_concurso SET codigo_cargo = nuevo_cod WHERE id = rec.id;
  END LOOP;
END $$;

-- ── 4. Sincronizar dim_cargos ─────────────────────────────────────────────────
INSERT INTO dim_cargos (codigo_cargo, codigo_registro, efector, estado, sub_estado, tipo_cargo_id, especialidad_id)
SELECT DISTINCT ON (c.codigo_cargo)
  c.codigo_cargo, c.codigo_registro, c.efector,
  'no_vigente', 'concurso', c.tipo_cargo_id, c.especialidad_id
FROM dim_concurso c
WHERE c.codigo_cargo IS NOT NULL
ON CONFLICT (codigo_cargo) DO NOTHING;

COMMIT;

-- Verificación
SELECT
  CASE
    WHEN codigo_cargo ~ '^CPH-P-'     THEN 'CPH-P'
    WHEN codigo_cargo ~ '^CPH-G-'     THEN 'CPH-G'
    WHEN codigo_cargo ~ '^CPH-J-POF-' THEN 'CPH-J-POF'
    WHEN codigo_cargo ~ '^CPH-J-POU-' THEN 'CPH-J-POU'
    WHEN codigo_cargo ~ '^ENF-J-'     THEN 'ENF-J'
    WHEN codigo_cargo ~ '^ENF-'       THEN 'ENF'
    WHEN codigo_cargo ~ '^TEC-J-'     THEN 'TEC-J'
    WHEN codigo_cargo ~ '^TEC-'       THEN 'TEC'
    WHEN codigo_cargo ~ '^SGAII-J-'   THEN 'SGAII-J'
    WHEN codigo_cargo ~ '^SGAII-'     THEN 'SGAII'
    WHEN codigo_cargo ~ '^EG-'        THEN 'EG'
    WHEN codigo_cargo ~ '^[0-9]'      THEN 'id_sial (pendiente)'
    WHEN codigo_cargo IS NULL         THEN 'null'
    ELSE 'otro: ' || left(codigo_cargo, 20)
  END AS formato,
  COUNT(*) AS en_concurso
FROM dim_concurso
GROUP BY 1 ORDER BY 1;

SELECT COUNT(*) AS total_dim_cargos FROM dim_cargos;
