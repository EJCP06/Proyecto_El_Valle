-- Permite asignar formularios individuales a un miembro específico de la familia.
-- Familiar: miembro_id IS NULL (todos los miembros de la familia responden).
-- Individual: miembro_id = <id> (solo ese miembro específico responde).

ALTER TABLE asignaciones
  ADD COLUMN IF NOT EXISTS miembro_id INTEGER REFERENCES miembros(id) ON DELETE CASCADE;

ALTER TABLE asignaciones
  DROP CONSTRAINT IF EXISTS asignaciones_formulario_id_familia_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_asignaciones_form_familia_miembro
  ON asignaciones (formulario_id, familia_id, (COALESCE(miembro_id, 0)));

CREATE INDEX IF NOT EXISTS idx_asignaciones_miembro
  ON asignaciones (miembro_id)
  WHERE miembro_id IS NOT NULL;
