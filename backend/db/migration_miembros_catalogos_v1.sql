-- Agrega datos_extra JSONB a miembros para almacenar catálogos personalizados
-- y crea el catálogo oficial de Sexo (cat_sexos).

ALTER TABLE miembros
  ADD COLUMN IF NOT EXISTS datos_extra JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE miembros
  DROP CONSTRAINT IF EXISTS miembros_sexo_check;

ALTER TABLE miembros
  ALTER COLUMN sexo TYPE VARCHAR(100);

CREATE TABLE IF NOT EXISTS cat_sexos (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL UNIQUE,
  activo BOOLEAN DEFAULT TRUE
);

INSERT INTO cat_sexos (nombre, activo) VALUES
  ('Masculino', TRUE),
  ('Femenino', TRUE)
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO catalogos_definicion (slug, nombre, descripcion, es_sistema, activo) VALUES
  ('sexos', 'Sexo', 'Sexo de los habitantes registrados en las familias.', TRUE, TRUE)
ON CONFLICT (slug) DO NOTHING;
