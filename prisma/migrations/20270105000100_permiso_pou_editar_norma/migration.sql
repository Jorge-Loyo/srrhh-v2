-- Modificación de la norma POU (versiones dim_pou_norma_*): guardar modificaciones y cargar la resolución.
-- Lo trabaja el rol Alta-Cargo y sus superiores Director y Administrador (Jorge, 28/12/2026).
-- El resto se ajusta desde /configuracion/permisos.
INSERT INTO "permisos" ("id", "modulo", "accion", "descripcion") VALUES
  (gen_random_uuid(), 'pou', 'editar_norma', 'Modificar la norma POU y cargar su resolución')
ON CONFLICT ("modulo", "accion") DO NOTHING;
INSERT INTO "role_permisos" ("role_id", "permiso_id")
SELECT r.id, p.id
FROM "roles" r
CROSS JOIN (SELECT id FROM "permisos" WHERE modulo = 'pou' AND accion = 'editar_norma') p
WHERE r.nombre IN ('Alta-Cargo', 'Director', 'Administrador')
ON CONFLICT ("role_id", "permiso_id") DO NOTHING;
