import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { RedisService } from '../cache/redis.service';
import { PERMISSION_CACHE_KEY, PERMISSION_CACHE_TTL_S, Permiso } from './auth.constants';

/**
 * Permisos efectivos de un usuario (módulo/acción). Se cachean en Redis
 * 60 s; se invalidan cuando el admin cambia permisos o el rol del usuario.
 */
@Injectable()
export class PermissionService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  async getPermisos(usuarioId: number): Promise<Permiso[]> {
    const key = PERMISSION_CACHE_KEY(usuarioId);
    const cached = await this.redis.get<Permiso[]>(key);
    if (cached) return cached;

    const res = await this.db.query(
      `SELECT p.modulo, p.accion
         FROM usuarios u
         INNER JOIN roles_permisos rp ON rp.rol = u.rol AND rp.activo = TRUE
         INNER JOIN permisos p ON p.id = rp.permiso_id AND p.activo = TRUE
        WHERE u.id = $1
        ORDER BY p.modulo, p.accion`,
      [usuarioId],
    );
    const permisos: Permiso[] = res.rows;
    await this.redis.set(key, permisos, PERMISSION_CACHE_TTL_S);
    return permisos;
  }

  async tienePermiso(usuarioId: number, modulo: string, accion: string): Promise<boolean> {
    const permisos = await this.getPermisos(usuarioId);
    return permisos.some((p) => p.modulo === modulo && p.accion === accion);
  }

  async invalidar(usuarioId: number): Promise<void> {
    await this.redis.del(PERMISSION_CACHE_KEY(usuarioId));
  }
}
