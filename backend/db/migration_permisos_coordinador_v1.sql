-- ============================================================
-- Proyecto El Valle
-- Migración: Permisos completos del rol Coordinador v1
-- ============================================================

BEGIN;

-- Limpiar permisos previos del rol coordinador para dejar exactamente los definidos
UPDATE roles_permisos
   SET activo = FALSE,
       updated_at = CURRENT_TIMESTAMP
 WHERE rol = 'coordinador';

-- Asignar permisos exactos del rol coordinador
INSERT INTO roles_permisos (rol, permiso_id, activo, updated_at)
SELECT 'coordinador', p.id, TRUE, CURRENT_TIMESTAMP
FROM permisos p
WHERE p.activo = TRUE
  AND (
    (p.modulo = 'dashboard'   AND p.accion IN ('ver'))
    OR (p.modulo = 'consejos'    AND p.accion IN ('ver', 'crear', 'editar', 'eliminar', 'desactivar', 'reactivar', 'observacion'))
    OR (p.modulo = 'familias'    AND p.accion IN ('ver', 'crear', 'editar', 'eliminar', 'desactivar', 'reactivar', 'formularios', 'observacion'))
    OR (p.modulo = 'miembros'    AND p.accion IN ('ver', 'crear', 'editar', 'eliminar'))
    OR (p.modulo = 'formularios' AND p.accion IN ('ver', 'crear', 'editar', 'eliminar', 'desactivar', 'reactivar', 'asignar', 'observacion'))
    OR (p.modulo = 'catalogos'   AND p.accion IN ('ver', 'crear', 'editar', 'eliminar', 'desactivar', 'reactivar'))
    OR (p.modulo = 'perfil'      AND p.accion IN ('ver'))
    OR (p.modulo = 'usuarios'    AND p.accion IN ('ver', 'crear', 'editar', 'eliminar', 'telegram', 'desactivar', 'reactivar', 'observacion'))
  )
ON CONFLICT (rol, permiso_id)
DO UPDATE SET activo = TRUE, updated_at = CURRENT_TIMESTAMP;

-- Sincronizar usuarios_permisos para todos los usuarios con rol coordinador
UPDATE usuarios_permisos up
   SET activo = FALSE
  FROM usuarios u
 WHERE up.usuario_id = u.id
   AND u.rol = 'coordinador';

INSERT INTO usuarios_permisos (usuario_id, permiso_id, activo)
SELECT u.id, rp.permiso_id, TRUE
  FROM usuarios u
  INNER JOIN roles_permisos rp
     ON rp.rol = u.rol
    AND rp.activo = TRUE
 WHERE u.rol = 'coordinador'
ON CONFLICT (usuario_id, permiso_id)
DO UPDATE SET activo = TRUE;

COMMIT;
