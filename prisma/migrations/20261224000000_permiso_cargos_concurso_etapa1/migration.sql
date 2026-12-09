-- Etapa 1 (caratulación) de los concursos: se gestiona desde Gestión de Cargos (/cargos/concurso).
-- Los módulos Concursos CPH / CEETPS quedan para las etapas posteriores (2 a 5).
-- Se asigna a los roles que ya tienen la pestaña Concurso de Gestión de Cargos; el resto se
-- ajusta desde /configuracion/permisos.
INSERT INTO "permisos" ("id", "modulo", "accion", "descripcion") VALUES
  (gen_random_uuid(), 'cargos', 'concurso:etapa1', 'Editar la etapa 1 (caratulación) de los concursos')
ON CONFLICT ("modulo", "accion") DO NOTHING;

INSERT INTO "role_permisos" ("role_id", "permiso_id")
SELECT rp.role_id, nuevo.id
FROM "role_permisos" rp
JOIN "permisos" tab ON tab.id = rp.permiso_id AND tab.modulo = 'cargos' AND tab.accion = 'tab:concurso'
CROSS JOIN (SELECT id FROM "permisos" WHERE modulo = 'cargos' AND accion = 'concurso:etapa1') nuevo
ON CONFLICT ("role_id", "permiso_id") DO NOTHING;
