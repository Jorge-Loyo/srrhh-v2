-- Notificaciones dirigidas a un usuario puntual (además del rol): p. ej. al supervisor cuando se le asigna un concurso.
-- usuario_id NULL = la ven todos los usuarios del rol (comportamiento anterior).
ALTER TYPE "TipoNotificacion" ADD VALUE IF NOT EXISTS 'concurso_asignado';
ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS usuario_id UUID;
CREATE INDEX IF NOT EXISTS notificaciones_usuario_leida_idx ON notificaciones (usuario_id, leida);
