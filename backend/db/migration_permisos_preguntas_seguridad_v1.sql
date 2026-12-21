-- ============================================================================
-- Migración: Permisos del módulo Preguntas de Seguridad v1
-- Agrega el módulo `preguntas_seguridad` con acciones:
-- ver, crear, editar, desactivar, reactivar, eliminar
-- ============================================================================

INSERT INTO permisos (modulo, accion, descripcion)
VALUES
  ('preguntas_seguridad', 'ver',        'Ver el módulo de preguntas de seguridad'),
  ('preguntas_seguridad', 'crear',      'Crear nueva pregunta de seguridad'),
  ('preguntas_seguridad', 'editar',     'Editar pregunta de seguridad'),
  ('preguntas_seguridad', 'desactivar', 'Desactivar pregunta de seguridad'),
  ('preguntas_seguridad', 'reactivar',  'Reactivar pregunta de seguridad'),
  ('preguntas_seguridad', 'eliminar',   'Eliminar pregunta de seguridad')
ON CONFLICT (modulo, accion) DO UPDATE
  SET activo = TRUE,
      descripcion = EXCLUDED.descripcion;

-- Asegurar que el rol Administrador tenga todos los permisos del módulo activos
INSERT INTO roles_permisos (rol, permiso_id, activo, updated_at)
SELECT 'administrador', p.id, TRUE, CURRENT_TIMESTAMP
FROM permisos p
WHERE p.modulo = 'preguntas_seguridad'
  AND p.activo = TRUE
ON CONFLICT (rol, permiso_id) DO UPDATE
  SET activo = TRUE,
      updated_at = CURRENT_TIMESTAMP;

-- Sincronizar usuarios_permisos para usuarios administradores
INSERT INTO usuarios_permisos (usuario_id, permiso_id, activo)
SELECT u.id, p.id, TRUE
FROM usuarios u
CROSS JOIN permisos p
WHERE u.rol = 'administrador'
  AND p.modulo = 'preguntas_seguridad'
  AND p.activo = TRUE
ON CONFLICT (usuario_id, permiso_id) DO UPDATE
  SET activo = TRUE;
