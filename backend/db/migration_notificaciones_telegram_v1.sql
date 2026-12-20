-- Registra qué notificaciones ya fueron enviadas por Telegram a cada usuario
-- para garantizar que cada notificación se envíe una sola vez.

CREATE TABLE IF NOT EXISTS notificaciones_telegram_enviadas (
  id SERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  notificacion_id VARCHAR(255) NOT NULL,
  enviado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (usuario_id, notificacion_id)
);

CREATE INDEX IF NOT EXISTS idx_notif_telegram_usuario
  ON notificaciones_telegram_enviadas (usuario_id);
