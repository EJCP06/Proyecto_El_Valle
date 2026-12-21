import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { LoadingService } from '../services/loading.service';

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const IGNORED_PATHS = ['/reportes/consultas/'];

/**
 * Interceptor global: muestra automáticamente el overlay centrado "Cargando..."
 * mientras dure cualquier petición de escritura (guardar, editar, confirmar,
 * desactivar, eliminar) y lo cierra en `finalize()` al terminar o fallar.
 */
export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
  const esEscritura = MUTATION_METHODS.has(req.method.toUpperCase());
  const omitir =
    !esEscritura ||
    req.headers.has('x-skip-loading') ||
    IGNORED_PATHS.some((p) => req.url.includes(p));

  if (omitir) {
    return next(req);
  }

  const loading = inject(LoadingService);
  loading.show(req.url.includes('/auth/logout') ? 'Cerrando sesión...' : 'Cargando...');

  return next(req).pipe(
    finalize(() => loading.hide()),
  );
};
