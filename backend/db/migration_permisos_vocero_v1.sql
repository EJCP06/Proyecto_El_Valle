-- ============================================================
-- Migración: Permisos base de voceros v1
--
-- Deja a todos los voceros activos con el conjunto funcional que
-- necesitan para operar: consultar y cargar censo (familias, miembros),
-- responder formularios y exportar reportes de sus consejos.
-- Corrige a los voceros que solo tenían `reportes.exportar`.
-- ============================================================

BEGIN;

INSERT INTO usuarios_permisos (usuario_id, permiso_id, activo)
SELECT u.id, p.id, TRUE
FROM usuarios u
CROSS JOIN permisos p
WHERE u.rol = 'vocero'
  AND u.activo = TRUE
  AND p.activo = TRUE
  AND (
    (p.modulo = 'dashboard' AND p.accion = 'ver')
    OR (p.modulo = 'consejos' AND p.accion = 'ver')
    OR (p.modulo = 'familias' AND p.accion IN ('ver', 'crear', 'editar'))
    OR (p.modulo = 'miembros' AND p.accion IN ('ver', 'crear', 'editar'))
    OR (p.modulo = 'formularios' AND p.accion IN ('ver', 'editar'))
    OR (p.modulo = 'reportes' AND p.accion IN ('ver', 'exportar'))
  )
ON CONFLICT (usuario_id, permiso_id)
DO UPDATE SET activo = TRUE;

COMMIT;
