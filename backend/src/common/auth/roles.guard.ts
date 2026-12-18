import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from './auth.constants';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;

    const req = context.switchToHttp().getRequest();
    const rol = String(req.user?.rol ?? '').toLowerCase();
    if (!req.user || !roles.includes(rol)) {
      throw new HttpException(
        { success: false, message: 'Forbidden: Insufficient permissions' },
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
