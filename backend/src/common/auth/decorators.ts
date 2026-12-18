import { SetMetadata } from '@nestjs/common';
import { PERMISSION_KEY, ROLES_KEY } from './auth.constants';

export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles.map((r) => r.toLowerCase()));

export const RequirePermission = (modulo: string, accion: string) =>
  SetMetadata(PERMISSION_KEY, { modulo, accion });
