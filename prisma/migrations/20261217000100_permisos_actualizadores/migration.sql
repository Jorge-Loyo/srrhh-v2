-- Permisos módulo actualizadores
INSERT INTO permisos (modulo, accion, descripcion) VALUES
  ('actualizadores', 'subir', 'Subir archivos al actualizador (concursos)'),
  ('actualizadores', 'ver',   'Ver comparaciones e historial de los actualizadores')
ON CONFLICT (modulo, accion) DO NOTHING;
