import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap, catchError, switchMap, map } from 'rxjs/operators';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  LoginRequest,
  LoginResponse,
  AuthUser,
  UserPermission,
  UserCouncil,
} from '../interfaces/auth.interface';
import { ApiResponse } from '../interfaces/api-response.interface';

const TOKEN_KEY = 'ev_token';
const USER_KEY = 'ev_user';
const PERMISSIONS_KEY = 'ev_permissions';
const COUNCILS_KEY = 'ev_councils';

interface AccessResponse {
  permisos: UserPermission[];
  consejos: UserCouncil[];
}

function readSessionJson<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    sessionStorage.removeItem(key);
    return fallback;
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = environment.apiUrl;

  private _token = signal<string | null>(
    sessionStorage.getItem(TOKEN_KEY)
  );

  private _user = signal<AuthUser | null>(
    readSessionJson<AuthUser | null>(USER_KEY, null)
  );

  private _permissions = signal<UserPermission[]>(
    readSessionJson<UserPermission[]>(PERMISSIONS_KEY, [])
  );

  private _councils = signal<UserCouncil[]>(
    readSessionJson<UserCouncil[]>(COUNCILS_KEY, [])
  );

  /**
   * Evita mostrar la alerta de sesión revocada más de una vez por sesión de login.
   * Se reinicia únicamente al iniciar sesión de nuevo.
   */
  private _sessionAlertShown = false;

  get sessionAlertShown(): boolean {
    return this._sessionAlertShown;
  }

  markSessionAlertShown(): void {
    this._sessionAlertShown = true;
  }

  /** Publicly readable signals */
  readonly currentUser = this._user.asReadonly();
  readonly permissions = this._permissions.asReadonly();
  readonly councils = this._councils.asReadonly();

  readonly isAdmin = computed(() => this._user()?.rol === 'administrador');
  readonly isCoordinador = computed(() => this._user()?.rol === 'coordinador');
  readonly isAdminOrCoordinador = computed(
    () => this._user()?.rol === 'administrador' || this._user()?.rol === 'coordinador'
  );
  readonly isVocero = computed(() => this._user()?.rol === 'vocero');

  constructor(private http: HttpClient) {}

  login(credentials: LoginRequest): Observable<ApiResponse<LoginResponse>> {
    return this.http
      .post<ApiResponse<LoginResponse>>(
        `${this.api}/auth/login`,
        credentials
      )
      .pipe(
        switchMap((res) => {
          if (!res.success) {
            return of(res);
          }

          this._sessionAlertShown = false;
          this._token.set(res.data.token);
          this._user.set(res.data.user);

          sessionStorage.setItem(TOKEN_KEY, res.data.token);
          sessionStorage.setItem(USER_KEY, JSON.stringify(res.data.user));

          return this.loadAccess().pipe(
            switchMap(() => of(res))
          );
        })
      );
  }

  loadAccess(): Observable<ApiResponse<AccessResponse>> {
    return this.http
      .get<ApiResponse<AccessResponse>>(
        `${this.api}/auth/me/acceso`
      )
      .pipe(
        tap((res) => {
          if (res.success && res.data) {
            this._permissions.set(res.data.permisos ?? []);
            this._councils.set(res.data.consejos ?? []);

            sessionStorage.setItem(
              PERMISSIONS_KEY,
              JSON.stringify(res.data.permisos ?? [])
            );

            sessionStorage.setItem(
              COUNCILS_KEY,
              JSON.stringify(res.data.consejos ?? [])
            );
          }
        })
      );
  }

  readonly modoMantenimiento = signal(false);

  getEstadoSistema(): Observable<ApiResponse<{ modoMantenimiento: boolean }>> {
    return this.http.get<ApiResponse<{ modoMantenimiento: boolean }>>(
      `${this.api}/auth/estado-sistema`
    );
  }

  setModoMantenimiento(activo: boolean): void {
    this.modoMantenimiento.set(activo);
    try {
      localStorage.setItem('ev_modo_mantenimiento', String(activo));
    } catch {
      /* ignore */
    }
  }

  refreshEstadoSistema(): void {
    this.getEstadoSistema().subscribe({
      next: (res) => this.modoMantenimiento.set(!!res.data?.modoMantenimiento),
      error: () => {},
    });
  }

  hasPermission(modulo: string, accion: string): boolean {
    if (this.isAdmin()) {
      return true;
    }

    return this._permissions().some(
      (permission) =>
        permission.modulo === modulo &&
        permission.accion === accion
    );
  }

  hasModulePermission(modulo: string): boolean {
    if (this.isAdmin()) {
      return true;
    }

    return this._permissions().some(
      (permission) =>
        permission.modulo === modulo &&
        permission.accion === 'ver'
    );
  }

  hasCouncil(councilId: number): boolean {
    if (this.isAdmin()) {
      return true;
    }

    return this._councils().some(
      (council) =>
        council.id === councilId &&
        council.activo !== false
    );
  }

  logout(skipApi = false): void {
    const token = this._token();

    if (token && !skipApi) {
      this.http
        .post<ApiResponse<any>>(`${this.api}/auth/logout`, {})
        .pipe(catchError(() => of(null)))
        .subscribe();
    }

    this.limpiarSesionLocal();
  }

  logoutAsync(): Observable<void> {
    const token = this._token();
    if (!token) {
      this.limpiarSesionLocal();
      return of(void 0);
    }

    return this.http.post<ApiResponse<any>>(`${this.api}/auth/logout`, {}).pipe(
      catchError(() => of(null)),
      tap(() => this.limpiarSesionLocal()),
      map(() => void 0),
    );
  }

  private limpiarSesionLocal(): void {
    this._token.set(null);
    this._user.set(null);
    this._permissions.set([]);
    this._councils.set([]);

    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(PERMISSIONS_KEY);
    sessionStorage.removeItem(COUNCILS_KEY);
  }

  isAuthenticated(): boolean {
    const token = this._token();

    if (!token) return false;

    try {
      const part = token.split('.')[1];
      if (!part) return false;
      const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
      const payload = JSON.parse(atob(padded));
      return payload.exp * 1000 > Date.now();
    } catch {
      return false;
    }
  }

  getToken(): string | null {
    return this._token();
  }

  /**
   * Consulta liviana de sesión: el backend responde 401 SESSION_REVOKED
   * si fue revocada.
   */
  checkSession(
    extra?: { headers?: Record<string, string> }
  ): Observable<ApiResponse<AuthUser>> {
    const defaultHeaders = { 'x-session-check': '1' };

    return this.http.get<ApiResponse<AuthUser>>(
      `${this.api}/auth/me`,
      {
        headers: {
          ...defaultHeaders,
          ...extra?.headers,
        },
      }
    );
  }

  refreshProfile(): Observable<ApiResponse<AuthUser>> {
    return this.http.get<ApiResponse<AuthUser>>(`${this.api}/auth/me`).pipe(
      tap((res) => {
        if (res.success && res.data) {
          const updated = {
            ...this._user(),
            ...res.data,
          };
          this._user.set(updated);
          sessionStorage.setItem(USER_KEY, JSON.stringify(updated));
        }
      }),
    );
  }

  changePassword(
    currentPassword: string,
    newPassword: string
  ): Observable<ApiResponse<any>> {
    return this.http.patch<ApiResponse<any>>(
      `${this.api}/auth/password`,
      {
        currentPassword,
        newPassword,
      }
    );
  }

  updateProfile(
    nombre: string,
    email: string,
    nombres?: string,
    apellidos?: string,
    tipoDocumento?: 'V' | 'E' | 'P',
    cedula?: string,
    password?: string,
    telefono?: string,
  ): Observable<ApiResponse<AuthUser>> {
    const body: Record<string, any> = {
      nombre,
      nombres,
      apellidos,
      tipoDocumento,
      cedula,
      email,
      telefono,
    };
    if (password && password.trim().length > 0) {
      body['password'] = password;
    }
    return this.http
      .patch<ApiResponse<AuthUser>>(`${this.api}/auth/me`, body)
      .pipe(
        tap((res) => {
          if (res.success && res.data) {
            const updated = {
              ...this._user(),
              ...res.data,
            };

            this._user.set(updated);
            sessionStorage.setItem(
              USER_KEY,
              JSON.stringify(updated)
            );
          }
        })
      );
  }

  solicitarRecuperacion(
    email: string,
    canal: 'email' | 'telegram' = 'email'
  ): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(
      `${this.api}/auth/recuperacion/solicitar`,
      {
        email,
        canal,
      }
    );
  }

  verificarOTP(
    email: string,
    codigo: string
  ): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(
      `${this.api}/auth/recuperacion/verificar`,
      {
        email,
        codigo,
      }
    );
  }

  restablecerPassword(
    email: string,
    codigo: string,
    newPassword: string
  ): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(
      `${this.api}/auth/recuperacion/restablecer`,
      {
        email,
        codigo,
        newPassword,
      }
    );
  }

  verificarPreguntas(
    email: string,
    respuestas: {
      preguntaId: number;
      respuesta: string;
    }[]
  ): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(
      `${this.api}/preguntas-seguridad/verify`,
      {
        email,
        respuestas,
      }
    );
  }

  resetPorPreguntas(
    email: string,
    respuestas: {
      preguntaId: number;
      respuesta: string;
    }[],
    newPassword: string
  ): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(
      `${this.api}/preguntas-seguridad/reset-password`,
      {
        email,
        respuestas,
        newPassword,
      }
    );
  }

  getPreguntasByUsuario(
    usuarioId: number
  ): Observable<ApiResponse<any>> {
    return this.http.get<ApiResponse<any>>(
      `${this.api}/preguntas-seguridad/usuario/${usuarioId}`
    );
  }

  getMisPreguntas(): Observable<ApiResponse<any>> {
    return this.http.get<ApiResponse<any>>(
      `${this.api}/preguntas-seguridad/mias`
    );
  }

  updateMisPreguntas(
    preguntas: {
      id?: number | null;
      preguntaId: number;
      respuesta: string;
    }[]
  ): Observable<ApiResponse<any>> {
    return this.http.put<ApiResponse<any>>(
      `${this.api}/preguntas-seguridad/mias`,
      {
        preguntas,
      }
    );
  }

  vincularTelegram(email: string, codigo: string): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(
      `${this.api}/auth/recuperacion/vincular-telegram`,
      { email, codigo }
    );
  }

  desvincularTelegram(): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(
      `${this.api}/auth/recuperacion/desvincular-telegram`,
      {}
    );
  }
}