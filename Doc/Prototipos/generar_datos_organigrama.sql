\pset format unaligned
\pset tuples_only on
\o /mnt/c/Users/soporte/AppData/Local/Temp/org_datos.json
WITH dh AS (
  SELECT sigla, codigo_reparticion AS cod, count(*) OVER (PARTITION BY sigla) AS n,
         CASE WHEN count(*) OVER (PARTITION BY sigla) > 1 THEN sigla || '-' || codigo_reparticion ELSE sigla END AS clave
  FROM dim_organigrama WHERE tipo = 'DHOS'
), nod AS (
  SELECT o.*, dh.clave, dh.cod AS raiz
  FROM dim_organigrama o
  JOIN dh ON o.sigla = dh.sigla AND (o.path LIKE '%/' || dh.cod || '/%' OR o.path LIKE '%/' || dh.cod)
), pu AS (
  SELECT cod_rep, count(*) AS n FROM dim_puestos
  WHERE cod_rep IS NOT NULL AND (puesto_hasta IS NULL OR puesto_hasta > now()) GROUP BY 1
), jfc AS (
  SELECT p.cod_rep, per.apellido_nombre AS nombre, p.literal_puesto AS puesto, a.codigo_cargo AS cargo, per.cuil AS cuil,
    COALESCE(
      CASE WHEN p.codigo_registro = '25' THEN 0 WHEN p.codigo_registro = '60' THEN 1 END,
      CASE WHEN p.codigo_registro IN ('37','83','85','87') AND p.jcat ~ '^[PG]6[0-5]$'
        THEN CASE substr(p.jcat, 3, 1) WHEN '0' THEN 10 WHEN '1' THEN 11 WHEN '2' THEN 12 WHEN '3' THEN 14 WHEN '4' THEN 15 ELSE 16 END
        WHEN p.codigo_registro IN ('37','83','85','87') AND p.jcat ~ '^Z(22|24|26|32)$'
        THEN CASE substr(p.jcat, 2, 2) WHEN '22' THEN 12 WHEN '24' THEN 14 WHEN '26' THEN 16 ELSE 15 END END,
      CASE WHEN a.codigo_cargo ~ '^(R-|TTR-)?AS-' THEN 0
           WHEN a.codigo_cargo ~ '^(R-|TTR-)?(RG-CG|GER)-' THEN 1
           WHEN a.codigo_cargo ~ '^(R-|TTR-)?(CPH-D|EG-D|EG-G)-' THEN 10.5
           WHEN a.codigo_cargo ~ '^(R-|TTR-)?CPH-SD-' THEN 11.5
           WHEN a.codigo_cargo ~ '^(R-|TTR-)?(CPH-J|TEC-J|ENF-J|EG-J|RES-J)' THEN 16.5 END
    ) AS rango
  FROM dim_puestos p
  JOIN dim_actividad_hechos a ON a.id_sial_rol = p.id_sial_rol AND a.fecha_hasta IS NULL
  JOIN dim_personas per ON per.cuil = a.cuil
  WHERE p.cod_rep IS NOT NULL AND (p.puesto_hasta IS NULL OR p.puesto_hasta > now())
    AND a.situacion_revista NOT ILIKE 'retenci%'
), jf AS (
  SELECT DISTINCT ON (cod_rep) cod_rep, nombre, puesto, cargo, cuil
  FROM jfc WHERE rango IS NOT NULL
  ORDER BY cod_rep, rango, cargo
), cr AS (
  SELECT r.codigo_reparticion AS cod, count(*) AS total,
         count(*) FILTER (WHERE c.sub_estado = 'Vacante') AS vac
  FROM dim_cargos_reparticion r JOIN dim_cargos c ON c.codigo_cargo = r.codigo_cargo GROUP BY 1
), vc AS (
  SELECT c.efector AS sigla,
    json_agg(json_build_array(c.codigo_cargo, c.literal_puesto, c.especialidad_cargo, c.codigo_registro, c.estado::text, ca.lit_cod_reg,
      COALESCE((SELECT r.codigo_reparticion FROM dim_cargos_reparticion r WHERE r.codigo_cargo = c.codigo_cargo LIMIT 1),
        (SELECT p.cod_rep FROM dim_actividad_hechos a JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol WHERE a.codigo_cargo = c.codigo_cargo AND p.cod_rep IS NOT NULL ORDER BY a.fecha_desde DESC NULLS LAST LIMIT 1)),
      (SELECT json_build_array(k.id, k.tipo::text, k.estado::text, k.etapa, k.ee_concurso, k.ee_baja) FROM dim_concurso k
        WHERE k.codigo_cargo = c.codigo_cargo AND k.estado::text NOT IN ('finalizado','suspendido') AND btrim(coalesce(k.ee_concurso, '')) <> ''
        ORDER BY k.created_at DESC LIMIT 1),
      (SELECT pb.cod_rep FROM dim_concurso kb JOIN dim_puestos pb ON pb.id_sial_rol = kb.id_sial_rol_baja
        WHERE kb.codigo_cargo = c.codigo_cargo AND kb.estado::text NOT IN ('finalizado','suspendido') ORDER BY kb.created_at DESC LIMIT 1)) ORDER BY c.codigo_registro, c.literal_puesto, c.codigo_cargo) AS vacantes
  FROM dim_cargos c LEFT JOIN dim_carreras ca ON ca.codigo_registro = c.codigo_registro
  WHERE c.sub_estado = 'Vacante' AND c.estado::text IN ('Vigente', 'En validación')
    AND (c.codigo_registro IN ('25','60')
      OR c.codigo_cargo ~ '^(R-|TTR-)?(CPH-J-POF|CPH-J-POU|CPH-D|CPH-SD|ENF-J|TEC-J|EG-J|GER|AS|RES-J|EG-D|EG-G|RG-CG)-')
  GROUP BY c.efector
), rpb AS (
  SELECT c.codigo_cargo, c.efector, c.estado::text AS est, c.sub_estado AS sub, c.codigo_registro AS cr, c.tipo_origen,
    coalesce(c.cargo_base_codigo, regexp_replace(c.codigo_cargo, '^(R-|TTR-)|-(TTR|R)$', '', 'g')) AS base
  FROM dim_cargos c
  WHERE (c.codigo_cargo ~ '^(R-|TTR-)' OR c.codigo_cargo ~ '-(TTR|R)$' OR c.tipo_origen IN ('R','TTR')) AND c.estado::text <> 'No vigente'
), rp AS (
  SELECT b.efector, json_agg(json_build_array(b.codigo_cargo, b.base, b.est, b.sub, b.cr, b.tipo_origen,
      oc.nombre, oc.cuil, oc.puesto, oc.cod_rep, ti.nombre, ti.cuil, ti.sr, ti.cod_rep, kc.conc, th.cod_rep) ORDER BY b.codigo_cargo) AS lst
  FROM rpb b
  LEFT JOIN LATERAL (SELECT per.apellido_nombre AS nombre, per.cuil, p.literal_puesto AS puesto, p.cod_rep
    FROM dim_actividad_hechos a JOIN dim_personas per ON per.cuil = a.cuil LEFT JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
    WHERE a.codigo_cargo = b.codigo_cargo AND a.fecha_hasta IS NULL LIMIT 1) oc ON true
  LEFT JOIN LATERAL (SELECT per.apellido_nombre AS nombre, per.cuil, a.situacion_revista AS sr, p.cod_rep
    FROM dim_actividad_hechos a JOIN dim_personas per ON per.cuil = a.cuil LEFT JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
    WHERE a.codigo_cargo = b.base AND a.fecha_hasta IS NULL LIMIT 1) ti ON true
  LEFT JOIN LATERAL (SELECT p2.cod_rep FROM dim_actividad_hechos a2 JOIN dim_puestos p2 ON p2.id_sial_rol = a2.id_sial_rol
    WHERE a2.cuil = ti.cuil AND a2.fecha_hasta IS NULL AND a2.situacion_revista NOT ILIKE 'retenci%'
    ORDER BY (p2.jcat IS NOT NULL) DESC, a2.fecha_desde DESC LIMIT 1) th ON true
  LEFT JOIN LATERAL (SELECT json_build_array(k.id, k.tipo::text, k.estado::text, k.etapa, k.ee_concurso, k.ee_baja) AS conc FROM dim_concurso k
    WHERE k.codigo_cargo = b.codigo_cargo AND k.estado::text NOT IN ('finalizado','suspendido') AND btrim(coalesce(k.ee_concurso, '')) <> '' ORDER BY k.created_at DESC LIMIT 1) kc ON true
  GROUP BY b.efector
), rt AS (
  SELECT p.efector, json_agg(json_build_array(a.codigo_cargo, per.apellido_nombre, per.cuil, p.cod_rep, p.literal_puesto, p.codigo_registro,
      ac.cargo, ac.puesto, ac.cod_rep, coalesce(p.especialidad, cx.especialidad_cargo), a.fecha_desde::date::text, oh.desc_rep, oh.sigla, oh.path_nombres) ORDER BY per.apellido_nombre) AS lst
  FROM dim_actividad_hechos a
  JOIN dim_personas per ON per.cuil = a.cuil
  JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
  LEFT JOIN dim_cargos cx ON cx.codigo_cargo = a.codigo_cargo
  LEFT JOIN LATERAL (SELECT a2.codigo_cargo AS cargo, p2.literal_puesto AS puesto, p2.cod_rep
    FROM dim_actividad_hechos a2 JOIN dim_puestos p2 ON p2.id_sial_rol = a2.id_sial_rol
    WHERE a2.cuil = a.cuil AND a2.fecha_hasta IS NULL AND a2.situacion_revista NOT ILIKE 'retenci%'
    ORDER BY (p2.jcat IS NOT NULL) DESC, a2.fecha_desde DESC LIMIT 1) ac ON true
  LEFT JOIN dim_organigrama oh ON oh.codigo_reparticion = ac.cod_rep
  WHERE a.fecha_hasta IS NULL AND a.situacion_revista ILIKE 'retenci%' AND p.efector IS NOT NULL
  GROUP BY p.efector
), pj AS (
  SELECT DISTINCT cuil FROM jf WHERE cuil IS NOT NULL
), per AS (
  SELECT p.cuil, json_build_array(p.apellido_nombre, p.fecha_nacimiento::text, p.sexo, p.especialidad, p.salud_1er_cargo::text,
    p.telefono, p.mail_personal, p.mail_laboral, concat_ws(', ', p.domicilio, p.localidad, p.provincia), p.id_sial) AS d
  FROM dim_personas p JOIN pj ON pj.cuil = p.cuil
), pcar AS (
  SELECT pj.cuil, json_agg(json_build_array(a.codigo_cargo, coalesce(pu.literal_puesto, c.literal_puesto), pu.especialidad, pu.efector,
    a.id_sial_rol, pu.codigo_registro, a.situacion_revista, a.fecha_desde::date::text, a.fecha_hasta::date::text, pu.jcat,
    c.estado::text, c.sub_estado, kc.conc, pu.cod_rep, og2.desc_rep, og2.sigla) ORDER BY (a.fecha_hasta IS NULL) DESC, a.fecha_desde DESC) AS cs
  FROM pj
  JOIN dim_actividad_hechos a ON a.cuil = pj.cuil
  LEFT JOIN dim_puestos pu ON pu.id_sial_rol = a.id_sial_rol
  LEFT JOIN dim_cargos c ON c.codigo_cargo = a.codigo_cargo
  LEFT JOIN dim_organigrama og2 ON og2.codigo_reparticion = pu.cod_rep
  LEFT JOIN LATERAL (
    SELECT json_build_array(k.id, k.tipo::text, k.estado::text, k.etapa, k.ee_concurso, k.ee_baja) AS conc FROM dim_concurso k
    WHERE k.codigo_cargo = a.codigo_cargo AND k.estado::text NOT IN ('finalizado','suspendido') AND btrim(coalesce(k.ee_concurso, '')) <> '' ORDER BY k.created_at DESC LIMIT 1
  ) kc ON true
  WHERE a.fecha_hasta IS NULL OR a.fecha_hasta > now() - interval '3 years'
  GROUP BY pj.cuil
), arr AS (
  SELECT n.clave, n.sigla, n.raiz,
    json_agg(json_build_array(n.codigo_reparticion, n.desc_rep, n.tipo, n.regimen_empleo, n.padre,
      coalesce(pu.n, 0), jf.nombre, jf.puesto, coalesce(cr.total, 0), coalesce(cr.vac, 0), jf.cargo, jf.cuil) ORDER BY n.lvl, n.codigo_reparticion) AS nodos
  FROM nod n
  LEFT JOIN pu ON pu.cod_rep = n.codigo_reparticion
  LEFT JOIN jf ON jf.cod_rep = n.codigo_reparticion
  LEFT JOIN cr ON cr.cod = n.codigo_reparticion
  GROUP BY n.clave, n.sigla, n.raiz
)
SELECT json_build_object('generado', to_char(now(), 'YYYY-MM-DD HH24:MI'),
  'personas', (SELECT json_object_agg(per.cuil, json_build_array(per.d, coalesce(pcar.cs, '[]'::json))) FROM per LEFT JOIN pcar ON pcar.cuil = per.cuil),
  'hospitales', json_object_agg(a.clave, json_build_object('sigla', a.sigla, 'nombre', coalesce(e.nombre, a.sigla), 'raiz', a.raiz, 'nodos', a.nodos, 'vacantes', coalesce(v.vacantes, '[]'::json), 'reemp', coalesce(rpl.lst, '[]'::json), 'reten', coalesce(rtl.lst, '[]'::json))))
FROM arr a LEFT JOIN dim_efectores e ON e.sigla = a.sigla LEFT JOIN vc v ON v.sigla = a.sigla LEFT JOIN rp rpl ON rpl.efector = a.sigla LEFT JOIN rt rtl ON rtl.efector = a.sigla;
\o
