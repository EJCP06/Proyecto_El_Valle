import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from './auth.constants';
import { PermissionService } from './permission.service';

/**
 * El admin pasa siempre;
 * toda acción distinta de "ver" exige también "ver" en el módulo.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permisos: PermissionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requerido = this.reflector.getAllAndOverride<{ modulo: string; accion: string }>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requerido) return true;

    const req = context.switchToHttp().getRequest();
    const user = req.user;
    if (!user?.id) {
      throw new HttpException({ success: false, message: 'Usuario no autenticado' }, HttpStatus.UNAUTHORIZED);
    }
    const rol = String(user.rol ?? '').toLowerCase();
    if (rol === 'administrador') return true;

    const { modulo, accion } = requerido;
    if (accion !== 'ver') {
      const puedeVer = await this.permisos.tienePermiso(user.id, modulo, 'ver');
      if (!puedeVer) {
        throw new HttpException(
          {
            success: false,
            code: 'PERMISSION_DENIED',
            message: `No tienes permiso para ver el módulo ${modulo}`,
          },
          HttpStatus.FORBIDDEN,
        );
      }
    }

    const permitido = await this.permisos.tienePermiso(user.id, modulo, accion);
    if (!permitido) {
      throw new HttpException(
        {
          success: false,
          code: 'PERMISSION_DENIED',
          message: `No tienes permiso para ${accion} en ${modulo}`,
        },
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
