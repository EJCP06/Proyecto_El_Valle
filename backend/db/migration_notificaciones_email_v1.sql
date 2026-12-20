-- Registra qué notificaciones ya fueron enviadas por correo a cada usuario
-- para garantizar que cada notificación se envíe una sola vez.

CREATE TABLE IF NOT EXISTS notificaciones_email_enviadas (
  id SERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  notificacion_id VARCHAR(255) NOT NULL,
  enviado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (usuario_id, notificacion_id)
);

CREATE INDEX IF NOT EXISTS idx_notif_email_usuario
  ON notificaciones_email_enviadas (usuario_id);
