import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { AuditService } from './audit.service';

// Rutas que se auditan explícitamente desde sus servicios para no duplicar trazas.
const RUTAS_EXPLICITAS = ['/api/auth', '/api/preguntas-seguridad', '/api/configuracion', '/api/backup'];
const METODOS_ESCRITURA = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ACCION_POR_METODO: Record<string, string> = {
  POST: 'CREAR',
  PUT: 'MODIFICAR',
  PATCH: 'MODIFICAR',
  DELETE: 'ELIMINAR',
};

function extraerEntidadDeUrl(url: string): string | null {
  const segmentos = (url || '').split('?')[0].split('/').filter(Boolean);
  for (let i = segmentos.length - 1; i >= 0; i--) {
    const n = Number(segmentos[i]);
    if (!(Number.isInteger(n) && n > 0)) return segmentos[i];
  }
  return null;
}

function extraerIdDeUrl(url: string): number | null {
  const segmentos = (url || '').split('?')[0].split('/').filter(Boolean);
  for (let i = segmentos.length - 1; i >= 0; i--) {
    const n = Number(segmentos[i]);
    if (Number.isInteger(n) && n > 0) return n;
  }
  return null;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest();
    const method = String(req?.method ?? '').toUpperCase();
    const originalUrl = String(req?.originalUrl ?? req?.url ?? '');

    if (!METODOS_ESCRITURA.has(method)) return next.handle();
    if (RUTAS_EXPLICITAS.some((r) => originalUrl.startsWith(r))) return next.handle();

    const entidad = extraerEntidadDeUrl(originalUrl) || 'sistema';
    const entidadId = extraerIdDeUrl(originalUrl);
    const accion = ACCION_POR_METODO[method];
    const detalle = req.body && Object.keys(req.body).length ? req.body : null;

    return next.handle().pipe(
      tap(() => {
        const status = context.switchToHttp().getResponse()?.statusCode ?? 200;
        if (status >= 400 || !req.user) return;
        void this.audit.registrar({ accion, entidad, entidadId, detalle, req });
      }),
    );
  }
}
