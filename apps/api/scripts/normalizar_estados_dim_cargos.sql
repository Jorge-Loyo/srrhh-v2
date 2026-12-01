-- B-15 (NO ejecutado): unifica dim_cargos.estado / sub_estado al vocabulario almacenado
-- ('Vigente' | 'En validación', 'Ocupado' | 'Vacante') en entornos escritos con el código anterior.
BEGIN;

UPDATE dim_cargos SET estado = 'Vigente'        WHERE estado = 'vigente';
UPDATE dim_cargos SET estado = 'En validación'  WHERE estado = 'validacion_vacante';
UPDATE dim_cargos SET sub_estado = 'Ocupado'    WHERE sub_estado = 'ocupado';
UPDATE dim_cargos SET sub_estado = 'Vacante'    WHERE sub_estado = 'vacante';

COMMIT;
