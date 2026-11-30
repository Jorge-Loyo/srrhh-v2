SELECT literal_puesto, especialidad, codigo_registro, codigo_cargo, motivo_origen
FROM dim_concurso
LIMIT 20;

SELECT dcon.codigo_cargo,
       dcon.literal_puesto AS lp_concurso,
       dc.literal_puesto   AS lp_cargos,
       dp.literal_puesto   AS lp_puestos,
       dp.especialidad
FROM dim_concurso dcon
JOIN dim_cargos dc ON dc.codigo_cargo = dcon.codigo_cargo
LEFT JOIN dim_puestos dp ON dp.id_sial_rol = dc.cargo_id_sistema
LIMIT 15;

SELECT motivo_origen, count(*) FROM dim_concurso GROUP BY motivo_origen;
