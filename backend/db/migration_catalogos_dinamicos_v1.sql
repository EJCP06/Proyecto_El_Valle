-- Catálogos dinámicos: permite gestionar tanto los catálogos base del sistema
-- como nuevos catálogos personalizados creados desde la interfaz.

CREATE TABLE IF NOT EXISTS catalogos_definicion (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(120) NOT NULL UNIQUE,
  nombre VARCHAR(120) NOT NULL,
  descripcion TEXT,
  es_sistema BOOLEAN NOT NULL DEFAULT FALSE,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS catalogos_elementos (
  id SERIAL PRIMARY KEY,
  catalogo_id INTEGER NOT NULL REFERENCES catalogos_definicion(id) ON DELETE CASCADE,
  nombre VARCHAR(150) NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (catalogo_id, nombre)
);

CREATE INDEX IF NOT EXISTS idx_catalogos_elementos_catalogo
  ON catalogos_elementos (catalogo_id);

INSERT INTO catalogos_definicion (slug, nombre, descripcion, es_sistema, activo) VALUES
  ('parentescos', 'Parentescos', 'Relaciones familiares entre los miembros del hogar.', TRUE, TRUE),
  ('estados-civiles', 'Estados Civiles', 'Situación civil de los habitantes registrados.', TRUE, TRUE),
  ('niveles-educativos', 'Niveles Educativos', 'Grados de instrucción académica de la comunidad.', TRUE, TRUE),
  ('ocupaciones', 'Ocupaciones', 'Oficios y actividades laborales de los habitantes.', TRUE, TRUE),
  ('tipos-vivienda', 'Tipos de Vivienda', 'Clasificación de las viviendas del consejo comunal.', TRUE, TRUE),
  ('tipos-discapacidad', 'Tipos de Discapacidad', 'Categorías de discapacidad para atención y seguimiento social.', TRUE, TRUE)
ON CONFLICT (slug) DO NOTHING;
