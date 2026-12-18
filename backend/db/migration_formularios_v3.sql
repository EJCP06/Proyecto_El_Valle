-- ============================================================
-- Migración: Formularios v3
--
--   1. Las preguntas se desactivan en vez de borrarse al editar un
--      formulario (columna `activo`).
--   2. Las respuestas pasan a guardarse por `pregunta.id` (clave
--      estable), no por el texto de la etiqueta.
--   3. Evita respuestas duplicadas cuando `miembro_id` es NULL
--      (alcance familiar): índice único por (asignación, miembro o 0).
-- ============================================================

BEGIN;

ALTER TABLE preguntas
  ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE;

-- Convierte claves de respuestas existentes que usaban el texto de la
-- pregunta a su `pregunta.id`. Si una clave no coincide, se conserva.
DO $$
DECLARE
  r RECORD;
  clave TEXT;
  valor JSONB;
  qid TEXT;
  nuevas JSONB;
BEGIN
  FOR r IN
    SELECT resp.id, resp.respuestas, a.formulario_id
      FROM respuestas resp
      INNER JOIN asignaciones a ON a.id = resp.asignacion_id
  LOOP
    IF r.respuestas IS NULL OR jsonb_typeof(r.respuestas) <> 'object' THEN
      CONTINUE;
    END IF;

    nuevas := '{}'::jsonb;
    FOR clave, valor IN SELECT key, value FROM jsonb_each(r.respuestas)
    LOOP
      qid := NULL;
      SELECT p.id INTO qid
        FROM preguntas p
       WHERE p.formulario_id = r.formulario_id AND p.id = clave;
      IF qid IS NULL THEN
        SELECT p.id INTO qid
          FROM preguntas p
         WHERE p.formulario_id = r.formulario_id AND p.label = clave
         LIMIT 1;
      END IF;

      IF qid IS NOT NULL THEN
        nuevas := nuevas || jsonb_build_object(qid, valor);
      ELSE
        nuevas := nuevas || jsonb_build_object(clave, valor);
      END IF;
    END LOOP;

    UPDATE respuestas SET respuestas = nuevas WHERE id = r.id;
  END LOOP;
END $$;

-- Unicidad por asignación y miembro, tratando NULL como "familiar".
ALTER TABLE respuestas DROP CONSTRAINT IF EXISTS respuestas_asignacion_id_miembro_id_key;
ALTER TABLE respuestas DROP CONSTRAINT IF EXISTS respuestas_asignacion_miembro_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_respuestas_asignacion_miembro
  ON respuestas (asignacion_id, COALESCE(miembro_id, 0));

COMMIT;
