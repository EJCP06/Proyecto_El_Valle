-- Agrega columna telefono a usuarios (idempotente)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS telefono VARCHAR(30);
