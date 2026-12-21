-- ============================================================================
-- Migración: Permisos `familias.responder` y `perfil.editar` v1
-- ============================================================================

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
    'telegram',
    'responder'
  ));

INSERT INTO permisos (modulo, accion, descripcion)
VALUES
  ('familias', 'responder', 'Responder formularios asignados a familias'),
  ('perfil',   'editar',    'Editar datos de la cuenta y preguntas de seguridad')
ON CONFLICT (modulo, accion) DO UPDATE
  SET activo = TRUE,
      descripcion = EXCLUDED.descripcion;

-- Administrador: ambos permisos activos
INSERT INTO roles_permisos (rol, permiso_id, activo, updated_at)
SELECT 'administrador', p.id, TRUE, CURRENT_TIMESTAMP
FROM permisos p
WHERE (p.modulo = 'familias' AND p.accion = 'responder')
   OR (p.modulo = 'perfil' AND p.accion = 'editar')
ON CONFLICT (rol, permiso_id) DO UPDATE
  SET activo = TRUE,
      updated_at = CURRENT_TIMESTAMP;

-- Coordinador: perfil.editar activo por defecto
INSERT INTO roles_permisos (rol, permiso_id, activo, updated_at)
SELECT 'coordinador', p.id, TRUE, CURRENT_TIMESTAMP
FROM permisos p
WHERE p.modulo = 'perfil' AND p.accion = 'editar'
ON CONFLICT (rol, permiso_id) DO UPDATE
  SET activo = TRUE,
      updated_at = CURRENT_TIMESTAMP;

-- Vocero: familias.responder y perfil.editar activos por defecto
INSERT INTO roles_permisos (rol, permiso_id, activo, updated_at)
SELECT 'vocero', p.id, TRUE, CURRENT_TIMESTAMP
FROM permisos p
WHERE (p.modulo = 'familias' AND p.accion = 'responder')
   OR (p.modulo = 'perfil' AND p.accion = 'editar')
ON CONFLICT (rol, permiso_id) DO UPDATE
  SET activo = TRUE,
      updated_at = CURRENT_TIMESTAMP;

-- Sincronizar usuarios_permisos con roles_permisos para los dos nuevos permisos
INSERT INTO usuarios_permisos (usuario_id, permiso_id, activo)
SELECT u.id, rp.permiso_id, TRUE
FROM usuarios u
INNER JOIN roles_permisos rp ON rp.rol = u.rol AND rp.activo = TRUE
INNER JOIN permisos p ON p.id = rp.permiso_id
WHERE (p.modulo = 'familias' AND p.accion = 'responder')
   OR (p.modulo = 'perfil' AND p.accion = 'editar')
ON CONFLICT (usuario_id, permiso_id) DO UPDATE
  SET activo = TRUE;
