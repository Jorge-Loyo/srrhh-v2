-- Completar fecha_inicio y fecha_baja del hijo desde dim_puestos
-- Cruce: dim_concurso.ee_baja = dim_puestos.doc_resp_baja → puesto_hasta

-- ── CPH: actualizar fecha_baja en hijo y fecha_inicio en padre ────────────────
UPDATE dim_concurso_cph h
SET fecha_baja = p.puesto_hasta
FROM dim_concurso c
JOIN (
  SELECT doc_resp_baja, MIN(puesto_hasta) AS puesto_hasta
  FROM dim_puestos
  WHERE doc_resp_baja IS NOT NULL AND puesto_hasta IS NOT NULL
  GROUP BY doc_resp_baja
) p ON p.doc_resp_baja = c.ee_baja
WHERE h.concurso_id = c.id
  AND h.fecha_baja IS NULL
  AND c.ee_baja IS NOT NULL;

UPDATE dim_concurso c
SET fecha_inicio = h.fecha_baja
FROM dim_concurso_cph h
WHERE h.concurso_id = c.id
  AND c.fecha_inicio IS NULL
  AND h.fecha_baja IS NOT NULL;

-- ── CEETPS: ídem ──────────────────────────────────────────────────────────────
UPDATE dim_concurso_ceetps h
SET fecha_baja = p.puesto_hasta
FROM dim_concurso c
JOIN (
  SELECT doc_resp_baja, MIN(puesto_hasta) AS puesto_hasta
  FROM dim_puestos
  WHERE doc_resp_baja IS NOT NULL AND puesto_hasta IS NOT NULL
  GROUP BY doc_resp_baja
) p ON p.doc_resp_baja = c.ee_baja
WHERE h.concurso_id = c.id
  AND h.fecha_baja IS NULL
  AND c.ee_baja IS NOT NULL;

UPDATE dim_concurso c
SET fecha_inicio = h.fecha_baja
FROM dim_concurso_ceetps h
WHERE h.concurso_id = c.id
  AND c.fecha_inicio IS NULL
  AND h.fecha_baja IS NOT NULL;

-- Verificación
SELECT tipo, COUNT(*) AS total, COUNT(fecha_inicio) AS con_fecha, COUNT(*) - COUNT(fecha_inicio) AS sin_fecha
FROM dim_concurso
GROUP BY tipo ORDER BY tipo;
