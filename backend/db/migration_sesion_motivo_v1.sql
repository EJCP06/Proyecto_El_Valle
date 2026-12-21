-- ============================================================================
-- Migración: Motivo de revocación en sesiones_usuario v1
-- Permite distinguir revocación por actualización de permisos (PERMISSIONS_UPDATED)
-- ============================================================================

ALTER TABLE sesiones_usuario
  ADD COLUMN IF NOT EXISTS motivo_revocacion VARCHAR(50);
