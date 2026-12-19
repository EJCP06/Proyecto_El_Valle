export const ROLES_KEY = 'ev:roles';
export const PERMISSION_KEY = 'ev:permission';

export const SESSION_KEY = (jti: string) => `ev:sess:${jti}`;
export const PERMISSION_CACHE_KEY = (usuarioId: number | string) => `ev:perm:${usuarioId}`;

export const SESSION_CACHE_TTL_S = 60;
export const PERMISSION_CACHE_TTL_S = 60;
export const INACTIVIDAD_MS = 5 * 60 * 1000;

export interface AuthenticatedUser {
  id: number;
  email: string;
  rol: 'administrador' | 'coordinador' | 'vocero' | string;
  jti: string;
}

export interface Permiso {
  modulo: string;
  accion: string;
}
