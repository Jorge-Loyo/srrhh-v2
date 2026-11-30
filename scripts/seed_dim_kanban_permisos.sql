-- Permisos módulo dim_kanban
INSERT INTO permisos (id, modulo, accion, descripcion) VALUES
  (gen_random_uuid(), 'dim_kanban', 'ver',       'Ver el kanban de concursos dim (vista sgrasv y supervisor)'),
  (gen_random_uuid(), 'dim_kanban', 'gestionar', 'Asignar concursos dim a usuarios y gestionar efectores dim')
ON CONFLICT (modulo, accion) DO NOTHING;

-- Asignar a roles
-- sgrasv: ver + gestionar
INSERT INTO role_permisos (role_id, permiso_id)
SELECT r.id, p.id
FROM roles r, permisos p
WHERE r.slug = 'sgrasv_5ac494e'
  AND p.modulo = 'dim_kanban'
ON CONFLICT DO NOTHING;

-- supervision_de_concursos: solo ver
INSERT INTO role_permisos (role_id, permiso_id)
SELECT r.id, p.id
FROM roles r, permisos p
WHERE r.slug = 'supervision_de_concursos_4ff21d6'
  AND p.modulo = 'dim_kanban'
  AND p.accion = 'ver'
ON CONFLICT DO NOTHING;
