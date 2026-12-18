-- Índices de rendimiento y llaves foráneas faltantes (idempotente)

CREATE INDEX IF NOT EXISTS idx_auditoria_created_at
  ON auditoria (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auditoria_usuario
  ON auditoria (usuario_id);

CREATE INDEX IF NOT EXISTS idx_auditoria_entidad
  ON auditoria (entidad);

CREATE INDEX IF NOT EXISTS idx_preguntas_formulario_activo_orden
  ON preguntas (formulario_id, activo, orden);

CREATE INDEX IF NOT EXISTS idx_asignaciones_familia
  ON asignaciones (familia_id);

CREATE INDEX IF NOT EXISTS idx_respuestas_miembro
  ON respuestas (miembro_id);

CREATE INDEX IF NOT EXISTS idx_preguntas_seguridad_usuario
  ON preguntas_seguridad (usuario_id);
