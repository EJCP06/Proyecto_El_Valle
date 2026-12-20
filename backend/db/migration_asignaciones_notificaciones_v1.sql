-- Registra quién realizó la asignación y quién completó un formulario
-- para alimentar las notificaciones entre roles.

ALTER TABLE asignaciones
  ADD COLUMN IF NOT EXISTS asignado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS completado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS completado_en TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_asignaciones_asignado_por
  ON asignaciones (asignado_por)
  WHERE asignado_por IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_asignaciones_completado_en
  ON asignaciones (completado_en DESC)
  WHERE completado_en IS NOT NULL;
