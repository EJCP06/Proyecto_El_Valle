-- ============================================================
-- Proyecto El Valle
-- Migración: Renombrar rol 'admin' a 'administrador' en toda la BD
-- ============================================================

BEGIN;

-- 1. Tabla usuarios
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_rol_check;

UPDATE usuarios
   SET rol = 'administrador',
       updated_at = CURRENT_TIMESTAMP
 WHERE LOWER(rol) = 'admin';

ALTER TABLE usuarios
  ADD CONSTRAINT usuarios_rol_check
  CHECK (rol IN ('administrador', 'coordinador', 'vocero'));

-- 2. Tabla roles_permisos
ALTER TABLE roles_permisos DROP CONSTRAINT IF EXISTS chk_roles_permisos_rol;

INSERT INTO roles_permisos (rol, permiso_id, activo, created_at, updated_at)
SELECT 'administrador', permiso_id, activo, created_at, CURRENT_TIMESTAMP
  FROM roles_permisos
 WHERE LOWER(rol) = 'admin'
ON CONFLICT (rol, permiso_id)
DO UPDATE SET activo = EXCLUDED.activo, updated_at = CURRENT_TIMESTAMP;

DELETE FROM roles_permisos WHERE LOWER(rol) = 'admin';

ALTER TABLE roles_permisos
  ADD CONSTRAINT chk_roles_permisos_rol
  CHECK (rol IN ('administrador', 'coordinador', 'vocero'));

-- Asegurar que administrador tenga todos los permisos activos
INSERT INTO roles_permisos (rol, permiso_id, activo, updated_at)
SELECT 'administrador', p.id, TRUE, CURRENT_TIMESTAMP
  FROM permisos p
 WHERE p.activo = TRUE
ON CONFLICT (rol, permiso_id)
DO UPDATE SET activo = TRUE, updated_at = CURRENT_TIMESTAMP;

COMMIT;
