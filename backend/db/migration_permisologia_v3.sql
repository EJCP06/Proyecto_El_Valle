-- ============================================================
-- Proyecto El Valle
-- Migración: Permisología v3 (acción `reactivar` por módulo)
-- ============================================================

BEGIN;

ALTER TABLE permisos DROP CONSTRAINT IF EXISTS chk_permisos_accion;

ALTER TABLE permisos
  ADD CONSTRAINT chk_permisos_accion
  CHECK (accion IN (
    'ver',
    'crear',
    'editar',
    'eliminar',
    'exportar',
    'desactivar',
    'reactivar',
    'observacion',
    'formularios',
    'asignar',
    'telegram'
  ));

INSERT INTO permisos (modulo, accion, descripcion)
VALUES
  ('consejos', 'reactivar', 'Reactivar consejos comunales desactivados'),
  ('familias', 'reactivar', 'Reactivar familias desactivadas'),
  ('formularios', 'reactivar', 'Reactivar formularios desactivados'),
  ('catalogos', 'reactivar', 'Reactivar elementos de catálogos desactivados'),
  ('usuarios', 'reactivar', 'Reactivar usuarios desactivados')
ON CONFLICT (modulo, accion) DO NOTHING;

INSERT INTO roles_permisos (rol, permiso_id, activo)
SELECT 'admin', p.id, TRUE
FROM permisos p
WHERE p.activo = TRUE
  AND p.accion = 'reactivar'
ON CONFLICT (rol, permiso_id)
DO UPDATE SET activo = TRUE, updated_at = CURRENT_TIMESTAMP;

COMMIT;
