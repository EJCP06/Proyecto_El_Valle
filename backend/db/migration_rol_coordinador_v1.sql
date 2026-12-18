-- Agrega el rol 'coordinador' a la restricción CHECK de usuarios (idempotente)

ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_rol_check;

ALTER TABLE usuarios ADD CONSTRAINT usuarios_rol_check
  CHECK (rol IN ('admin', 'coordinador', 'vocero'));
