-- Poblar etapa y fecha_inicio en dim_concurso
-- a-autzn → etapa 1 (pendiente de autorización, aún no arrancó el concurso)

-- ── CPH ──────────────────────────────────────────────────────────────────────
UPDATE dim_concurso c
SET
  etapa = CASE
    WHEN h.dispo_desierta IS NOT NULL OR h.resolucion_designacion IS NOT NULL
      OR h.ee_designacion IS NOT NULL OR h.fecha_apto_medico IS NOT NULL
      OR h.fecha_ite IS NOT NULL OR h.reso_a_la_firma = true
      OR h.proyecto_resolucion = true OR h.carga_documentacion = true
      THEN 5
    WHEN h.fecha_insal IS NOT NULL OR h.fecha_ifacs IS NOT NULL
      THEN 4
    WHEN h.fecha_orden_merito IS NOT NULL OR h.fecha_examen IS NOT NULL
      OR h.fecha_insc_desde IS NOT NULL
      THEN 3
    WHEN h.sorteo_jurado IS NOT NULL OR h.disposicion IS NOT NULL
      THEN 2
    ELSE 1  -- vacante, a-caratulado, a-autzn, no iniciado
  END,
  fecha_inicio = COALESCE(
    h.fecha_baja,
    h.fecha_autorizacion,
    h.sorteo_jurado,
    h.fecha_insc_desde,
    h.fecha_examen,
    h.fecha_orden_merito,
    h.fecha_ifacs,
    h.fecha_insal
  )
FROM dim_concurso_cph h
WHERE h.concurso_id = c.id;

-- ── CEETPS ────────────────────────────────────────────────────────────────────
UPDATE dim_concurso c
SET
  etapa = CASE
    WHEN h.dispo_desierta IS NOT NULL OR h.resolucion_designacion IS NOT NULL
      OR h.dispo_designacion IS NOT NULL OR h.expediente_designacion IS NOT NULL
      OR h.alta_sial = true
      THEN 5
    WHEN h.fecha_insal IS NOT NULL OR h.fecha_ifacs IS NOT NULL
      THEN 4
    WHEN h.fecha_orden_merito IS NOT NULL OR h.fecha_examen IS NOT NULL
      OR h.fecha_insc_desde IS NOT NULL
      THEN 3
    WHEN h.dispo_llamado IS NOT NULL
      THEN 2
    ELSE 1  -- vacante, a-caratulado, a-autzn, autorizado sin dispo
  END,
  fecha_inicio = COALESCE(
    h.fecha_baja,
    h.fecha_autorizacion,
    h.fecha_caratulacion,
    h.fecha_insc_desde,
    h.fecha_examen,
    h.fecha_orden_merito,
    h.fecha_ifacs,
    h.fecha_insal
  )
FROM dim_concurso_ceetps h
WHERE h.concurso_id = c.id;

-- Verificación
SELECT tipo, etapa, COUNT(*) AS total, COUNT(fecha_inicio) AS con_fecha
FROM dim_concurso
GROUP BY tipo, etapa
ORDER BY tipo, etapa;
