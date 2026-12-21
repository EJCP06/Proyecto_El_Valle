import { apiErrorMessage } from '../utils/http-error';
import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import Swal from 'sweetalert2';

const PUBLIC_AUTH_PATHS = [
  '/auth/login',
  '/auth/logout',
  '/auth/recuperacion/',
  '/preguntas-seguridad/verify',
  '/preguntas-seguridad/reset-password',
];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const token = auth.getToken();

  const authReq = token
    ? req.clone({
        setHeaders: { Authorization: `Bearer ${token}` },
      })
    : req;

  return next(authReq).pipe(
    catchError((error: HttpErrorResponse) => {
      const esRutaPublicaAuth = PUBLIC_AUTH_PATHS.some((p) => req.url.includes(p));
      if (error.status === 401 && !esRutaPublicaAuth) {
        const code = error.error?.code;
        if (code === 'PERMISSIONS_UPDATED' || code === 'SESSION_REVOKED' || code === 'SESSION_INACTIVE') {
          if (auth.isAuthenticated() && !auth.sessionAlertShown) {
            auth.markSessionAlertShown();
            const isPerms = code === 'PERMISSIONS_UPDATED';
            const isDark = document.documentElement.classList.contains('dark');
            Swal.fire({
              title: isPerms
                ? 'Permisos actualizados'
                : code === 'SESSION_INACTIVE'
                  ? 'Sesión terminada'
                  : 'Sesión cerrada',
              text: isPerms
                ? 'Tus permisos fueron actualizados. Se cerrará tu sesión para que vuelvas a ingresar con los cambios aplicados.'
                : apiErrorMessage(error, 'Tu sesión fue cerrada porque iniciaste sesión en otro dispositivo.'),
              icon: isPerms ? 'info' : 'warning',
              confirmButtonText: isPerms ? 'De acuerdo' : 'Entendido',
              confirmButtonColor: isDark ? '#0D9488' : '#1B365D',
              background: isDark ? '#111C33' : '#FFFFFF',
              color: isDark ? '#F8FAFC' : '#0F172A',
              allowOutsideClick: false,
              allowEscapeKey: false,
            }).then(() => {
              auth.logout(true);
              router.navigate(['/login']);
            });
          } else if (!auth.isAuthenticated()) {
            auth.logout(true);
            router.navigate(['/login']);
          }
          return throwError(() => error);
        }
        auth.logout(true);
        router.navigate(['/login']);
      }
      return throwError(() => error);
    })
  );
};
