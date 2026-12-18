import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

const CAMPOS_SENSIBLES = new Set([
  'password', 'newPassword', 'currentPassword', 'confirmPassword',
  'token', 'resetToken', 'codigo', 'respuesta', 'respuestas',
  'reset_token', 'token_hash', 'jti',
]);

export function sanearDetalle<T>(detalle: T): T {
  if (!detalle || typeof detalle !== 'object') return detalle;
  if (Array.isArray(detalle)) {
    return detalle.map((v) => (v && typeof v === 'object' ? sanearDetalle(v) : v)) as any;
  }
  const limpio: Record<string, any> = {};
  for (const [clave, valor] of Object.entries(detalle as Record<string, any>)) {
    if (CAMPOS_SENSIBLES.has(clave)) {
      limpio[clave] = '***';
    } else if (valor && typeof valor === 'object') {
      limpio[clave] = sanearDetalle(valor);
    } else {
      limpio[clave] = valor;
    }
  }
  return limpio as T;
}

export interface AuditoriaInput {
  accion: string;
  entidad: string;
  entidadId?: number | string | null;
  detalle?: unknown;
  usuarioId?: number | null;
  ip?: string | null;
  req?: any;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly db: DatabaseService) {}

  /** Nunca rompe la petición: los errores solo se registran en el log. */
  async registrar(input: AuditoriaInput): Promise<void> {
    try {
      const usuarioId = input.usuarioId ?? input.req?.user?.id ?? null;
      const ip = input.ip ?? input.req?.ip ?? null;
      await this.db.query(
        `INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalle, ip)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          usuarioId ?? null,
          input.accion,
          input.entidad,
          input.entidadId ?? null,
          input.detalle != null ? sanearDetalle(input.detalle) : null,
          ip ?? null,
        ],
      );
    } catch (error: any) {
      this.logger.error(`Error al registrar auditoría: ${error?.message ?? error}`);
    }
  }
}
