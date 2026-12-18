-- ============================================================
-- Proyecto El Valle
-- Migración: Permisología v2 (acciones granulares + familias.activo)
-- ============================================================

BEGIN;

-- 1. Columna activo en familias (para desactivar familias que ya no pertenecen al consejo)
ALTER TABLE familias
  ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_familias_activo
  ON familias(activo);

-- 2. Ampliar acciones válidas en el catálogo de permisos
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
    'observacion',
    'formularios',
    'asignar',
    'telegram'
  ));

-- 3. Insertar nuevos módulos y acciones granulares en el catálogo
INSERT INTO permisos (modulo, accion, descripcion)
VALUES
  -- Consejos Comunales
  ('consejos', 'desactivar', 'Desactivar o reactivar consejos comunales'),
  ('consejos', 'observacion', 'Ver detalle / observación del consejo comunal'),

  -- Familias
  ('familias', 'desactivar', 'Desactivar o reactivar familias'),
  ('familias', 'formularios', 'Ver formularios asignados y respuestas de la familia'),
  ('familias', 'observacion', 'Ver detalle / observación de la familia'),

  -- Formularios
  ('formularios', 'desactivar', 'Desactivar o reactivar formularios'),
  ('formularios', 'asignar', 'Asignar formularios a familias'),
  ('formularios', 'observacion', 'Ver detalle / observación del formulario'),

  -- Catálogos
  ('catalogos', 'desactivar', 'Desactivar o reactivar elementos de catálogos'),

  -- Perfil
  ('perfil', 'ver', 'Ver y gestionar el perfil propio'),

  -- Usuarios
  ('usuarios', 'desactivar', 'Desactivar o reactivar usuarios'),
  ('usuarios', 'telegram', 'Vincular cuenta de Telegram a usuarios'),
  ('usuarios', 'observacion', 'Ver detalle / observación del usuario'),

  -- Permisología
  ('permisologia', 'ver', 'Acceder al módulo de permisología'),

  -- Seguridad de Red
  ('seguridad_red', 'ver', 'Acceder al módulo de seguridad de red')
ON CONFLICT (modulo, accion) DO NOTHING;

-- 4. Asegurar que el rol Administrador tenga todos los permisos activos
INSERT INTO roles_permisos (rol, permiso_id, activo)
SELECT 'admin', p.id, TRUE
FROM permisos p
WHERE p.activo = TRUE
ON CONFLICT (rol, permiso_id)
DO UPDATE SET activo = TRUE, updated_at = CURRENT_TIMESTAMP;

COMMIT;
