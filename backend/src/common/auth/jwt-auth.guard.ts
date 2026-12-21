import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DatabaseService } from '../database/database.service';
import { RedisService } from '../cache/redis.service';
import { AuditService } from '../audit/audit.service';
import { INACTIVIDAD_MS, SESSION_CACHE_TTL_S, SESSION_KEY } from './auth.constants';

interface SesionCache {
  usuarioId: number;
  revocada: boolean;
  motivoRevocacion?: string | null;
  expiraEn: string;
  ultimaActividad: string;
}

/**
 * Cadena de autenticación: JWT válido → sesión en Redis → si no está, en
 * PostgreSQL (con el pool) → se guarda en Redis. Aplica sesión única,
 * revocación e inactividad de 5 minutos igual que el backend Express.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers?.authorization;
    if (!authHeader || !String(authHeader).startsWith('Bearer ')) {
      throw new HttpException({ success: false, message: 'Token de autorización requerido' }, HttpStatus.UNAUTHORIZED);
    }

    const token = String(authHeader).slice(7);
    let payload: any;
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch (error: any) {
      if (error?.name === 'TokenExpiredError') {
        throw new HttpException({ success: false, code: 'TOKEN_EXPIRED', message: 'Token expirado' }, HttpStatus.UNAUTHORIZED);
      }
      throw new HttpException({ success: false, message: 'Token inválido' }, HttpStatus.UNAUTHORIZED);
    }

    const jti = payload?.jti;
    const key = SESSION_KEY(jti);
    let sesion = await this.redis.get<SesionCache>(key);

    if (!sesion) {
      const res = await this.db.query(
        `SELECT usuario_id, revocada, motivo_revocacion, expira_en, ultima_actividad
           FROM sesiones_usuario WHERE jti = $1`,
        [jti],
        { cache: false },
      );
      if (res.rows.length === 0) {
        throw new HttpException({ success: false, message: 'Sesión inválida o expirada' }, HttpStatus.UNAUTHORIZED);
      }
      const row = res.rows[0];
      sesion = {
        usuarioId: row.usuario_id,
        revocada: row.revocada,
        motivoRevocacion: row.motivo_revocacion ?? null,
        expiraEn: new Date(row.expira_en).toISOString(),
        ultimaActividad: new Date(row.ultima_actividad).toISOString(),
      };
      await this.redis.set(key, sesion, SESSION_CACHE_TTL_S);
    }

    const ahora = Date.now();
    const expirada = new Date(sesion.expiraEn).getTime() <= ahora;

    if (sesion.revocada) {
      if (sesion.motivoRevocacion === 'PERMISSIONS_UPDATED') {
        throw new HttpException(
          {
            success: false,
            code: 'PERMISSIONS_UPDATED',
            message: 'Tus permisos fueron actualizados. Por seguridad, vuelve a iniciar sesión para aplicar los cambios.',
          },
          HttpStatus.UNAUTHORIZED,
        );
      }
      const fuePorInactividad = new Date(sesion.ultimaActividad).getTime() < ahora - INACTIVIDAD_MS;
      await this.audit.registrar({
        accion: fuePorInactividad ? 'SESIÓN REVOCADA POR INACTIVIDAD' : 'SESIÓN REVOCADA',
        entidad: 'AUTENTICACIÓN',
        entidadId: sesion.usuarioId,
        usuarioId: sesion.usuarioId,
        req,
      });
      throw new HttpException(
        fuePorInactividad
          ? {
              success: false,
              code: 'SESSION_INACTIVE',
              message: 'Tu sesión terminó por inactividad. Vuelve a iniciar sesión.',
            }
          : {
              success: false,
              code: 'SESSION_REVOKED',
              message: 'Tu sesión fue cerrada porque se inició sesión nuevamente con tu cuenta.',
            },
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (expirada) {
      await this.redis.del(key);
      throw new HttpException({ success: false, message: 'Sesión inválida o expirada' }, HttpStatus.UNAUTHORIZED);
    }

    if (new Date(sesion.ultimaActividad).getTime() < ahora - INACTIVIDAD_MS) {
      await this.db.query(
        `UPDATE sesiones_usuario SET revocada = true WHERE jti = $1`,
        [jti],
        { invalidarCache: false },
      );
      sesion = { ...sesion, revocada: true };
      await this.redis.set(key, sesion, SESSION_CACHE_TTL_S);
      await this.audit.registrar({
        accion: 'TERMINAR SESIÓN POR INACTIVIDAD',
        entidad: 'AUTENTICACIÓN',
        entidadId: sesion.usuarioId,
        usuarioId: sesion.usuarioId,
        req,
      });
      throw new HttpException(
        { success: false, code: 'SESSION_INACTIVE', message: 'Tu sesión terminó por inactividad. Vuelve a iniciar sesión.' },
        HttpStatus.UNAUTHORIZED,
      );
    }

    // Los chequeos de sesión del frontend no cuentan como actividad.
    if (req.headers?.['x-session-check'] !== '1') {
      await this.db.query(
        `UPDATE sesiones_usuario SET ultima_actividad = NOW() WHERE jti = $1`,
        [jti],
        { invalidarCache: false },
      );
      sesion.ultimaActividad = new Date(ahora).toISOString();
      await this.redis.set(key, sesion, SESSION_CACHE_TTL_S);
    }

    req.user = { id: payload.sub, email: payload.email, rol: payload.rol, jti };
    return true;
  }
}
