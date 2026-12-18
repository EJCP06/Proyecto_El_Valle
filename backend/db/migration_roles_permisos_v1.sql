-- ============================================================
-- Proyecto El Valle
-- Migración: Permisología por roles (roles_permisos) v1
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS roles_permisos (
    rol VARCHAR(30) NOT NULL,
    permiso_id INTEGER NOT NULL
        REFERENCES permisos(id)
        ON DELETE CASCADE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (rol, permiso_id),

    CONSTRAINT chk_roles_permisos_rol
        CHECK (rol IN ('admin', 'coordinador', 'vocero'))
);

CREATE INDEX IF NOT EXISTS idx_roles_permisos_rol
    ON roles_permisos(rol, activo);

-- 1. Administrador: todos los permisos activos
INSERT INTO roles_permisos (rol, permiso_id, activo)
SELECT 'admin', p.id, TRUE
FROM permisos p
WHERE p.activo = TRUE
ON CONFLICT (rol, permiso_id) DO NOTHING;

-- 2. Coordinador: todos los módulos operativos y gestión de usuarios
--    (excluye auditoria, configuracion y backup que son exclusivos de admin)
INSERT INTO roles_permisos (rol, permiso_id, activo)
SELECT 'coordinador', p.id, TRUE
FROM permisos p
WHERE p.activo = TRUE
  AND p.modulo IN (
    'dashboard',
    'consejos',
    'familias',
    'miembros',
    'formularios',
    'reportes',
    'catalogos',
    'usuarios'
  )
ON CONFLICT (rol, permiso_id) DO NOTHING;

-- 3. Vocero: permisos operativos base
INSERT INTO roles_permisos (rol, permiso_id, activo)
SELECT 'vocero', p.id, TRUE
FROM permisos p
WHERE p.activo = TRUE
  AND (
    (p.modulo = 'dashboard' AND p.accion = 'ver')
    OR (p.modulo = 'consejos' AND p.accion = 'ver')
    OR (p.modulo = 'familias' AND p.accion IN ('ver', 'crear', 'editar'))
    OR (p.modulo = 'miembros' AND p.accion IN ('ver', 'crear', 'editar'))
    OR (p.modulo = 'formularios' AND p.accion IN ('ver', 'editar'))
    OR (p.modulo = 'reportes' AND p.accion IN ('ver', 'exportar'))
  )
ON CONFLICT (rol, permiso_id) DO NOTHING;

COMMIT;
