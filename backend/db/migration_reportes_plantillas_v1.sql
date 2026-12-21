-- ============================================================================
-- Migración: Constructor de Reportes, Plantillas y Permisos v1
-- ============================================================================

-- 1. Ampliar acciones válidas del catálogo de permisos con `plantillas`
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
    'responder',
    'plantillas'
  ));

-- 2. Asegurar los 3 permisos del módulo reportes
INSERT INTO permisos (modulo, accion, descripcion)
VALUES
  ('reportes', 'ver',        'Ver y consultar el módulo de reportes'),
  ('reportes', 'exportar',   'Exportar reportes en formato PDF y Excel'),
  ('reportes', 'plantillas', 'Crear, editar y eliminar plantillas de reportes')
ON CONFLICT (modulo, accion) DO UPDATE
  SET activo = TRUE,
      descripcion = EXCLUDED.descripcion;

-- Administrador: todos los permisos de reportes activos
INSERT INTO roles_permisos (rol, permiso_id, activo, updated_at)
SELECT 'administrador', p.id, TRUE, CURRENT_TIMESTAMP
FROM permisos p
WHERE p.modulo = 'reportes' AND p.activo = TRUE
ON CONFLICT (rol, permiso_id) DO UPDATE
  SET activo = TRUE,
      updated_at = CURRENT_TIMESTAMP;

-- Sincronizar usuarios_permisos para administradores
INSERT INTO usuarios_permisos (usuario_id, permiso_id, activo)
SELECT u.id, p.id, TRUE
FROM usuarios u
CROSS JOIN permisos p
WHERE u.rol = 'administrador'
  AND p.modulo = 'reportes'
  AND p.activo = TRUE
ON CONFLICT (usuario_id, permiso_id) DO UPDATE
  SET activo = TRUE;

-- 3. Tabla de plantillas guardadas de reportes
CREATE TABLE IF NOT EXISTS reportes_plantillas (
  id            SERIAL PRIMARY KEY,
  nombre        VARCHAR(150) NOT NULL,
  descripcion   TEXT,
  titulo_export VARCHAR(200),
  institucion   VARCHAR(200),
  configuracion JSONB NOT NULL DEFAULT '{}'::jsonb,
  creado_por    INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  activo        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_reportes_plantillas_activo
  ON reportes_plantillas (activo, id DESC);
