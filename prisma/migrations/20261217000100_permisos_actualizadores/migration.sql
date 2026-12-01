-- Permisos módulo actualizadores
-- permisos.id no tiene DEFAULT en todas las bases: se pasa explícito, como las demás migraciones de permisos.
INSERT INTO permisos (id, modulo, accion, descripcion) VALUES
  (gen_random_uuid(), 'actualizadores', 'subir', 'Subir archivos al actualizador (concursos)'),
  (gen_random_uuid(), 'actualizadores', 'ver',   'Ver comparaciones e historial de los actualizadores')
ON CONFLICT (modulo, accion) DO NOTHING;
