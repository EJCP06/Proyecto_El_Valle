export interface LoginRequest {
  email: string;
  password: string;
}

export interface UserPermission {
  id: number;
  modulo: string;
  accion: 'ver' | 'crear' | 'editar' | 'eliminar' | 'exportar';
}

export interface UserCouncil {
  id: number;
  nombre: string;
  rif?: string | null;
  activo?: boolean;
  createdAt?: string;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface AuthUser {
  id: number;
  nombre: string;
  nombres?: string;
  apellidos?: string;
  tipoDocumento?: 'V' | 'E' | 'P' | null;
  cedula?: string | null;
  email: string;
  telefono?: string | null;
  telegramChatId?: string | null;
  rol: 'administrador' | 'coordinador' | 'vocero';
  permisos?: UserPermission[];
  consejos?: UserCouncil[];
}

export interface JwtPayload {
  sub: number;
  email: string;
  rol: string;
  iat: number;
  exp: number;
}