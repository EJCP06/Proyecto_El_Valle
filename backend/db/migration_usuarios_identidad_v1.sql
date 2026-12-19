-- ============================================================
-- Proyecto El Valle
-- Migración: Campos de identidad en usuarios (nombres, apellidos, tipo_documento, cedula)
-- ============================================================

BEGIN;

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS nombres VARCHAR(120),
  ADD COLUMN IF NOT EXISTS apellidos VARCHAR(120),
  ADD COLUMN IF NOT EXISTS tipo_documento VARCHAR(2),
  ADD COLUMN IF NOT EXISTS cedula VARCHAR(30);

ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS chk_usuarios_tipo_documento;

ALTER TABLE usuarios
  ADD CONSTRAINT chk_usuarios_tipo_documento
  CHECK (tipo_documento IS NULL OR tipo_documento IN ('V', 'E', 'P'));

-- Backfill de nombres y apellidos para usuarios ya existentes
UPDATE usuarios
   SET nombres = CASE
         WHEN POSITION(' ' IN TRIM(nombre)) > 0
           THEN SPLIT_PART(TRIM(nombre), ' ', 1)
         ELSE TRIM(nombre)
       END,
       apellidos = CASE
         WHEN POSITION(' ' IN TRIM(nombre)) > 0
           THEN TRIM(SUBSTRING(TRIM(nombre) FROM POSITION(' ' IN TRIM(nombre)) + 1))
         ELSE ''
       END
 WHERE nombres IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_usuarios_tipo_cedula
  ON usuarios(tipo_documento, cedula)
  WHERE cedula IS NOT NULL AND TRIM(cedula) <> '';

COMMIT;
