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
        if (code === 'SESSION_REVOKED' || code === 'SESSION_INACTIVE') {
          if (auth.isAuthenticated() && !auth.sessionAlertShown) {
            auth.markSessionAlertShown();
            Swal.fire({
              title: code === 'SESSION_INACTIVE' ? 'Sesión terminada' : 'Sesión cerrada',
              text: apiErrorMessage(error, 'Tu sesión fue cerrada porque iniciaste sesión en otro dispositivo.'),
              icon: 'warning',
              confirmButtonText: 'Entendido',
              confirmButtonColor: '#2563eb',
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
