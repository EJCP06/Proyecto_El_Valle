import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { AuditService } from './audit.service';

// Rutas que se auditan explícitamente desde sus servicios para no duplicar trazas.
const RUTAS_EXPLICITAS = [
  '/api/auth',
  '/api/preguntas-seguridad',
  '/api/configuracion',
  '/api/backup',
  '/api/permisologia',
];
const METODOS_ESCRITURA = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ACCION_POR_METODO: Record<string, string> = {
  POST: 'CREAR',
  PUT: 'MODIFICAR',
  PATCH: 'MODIFICAR',
  DELETE: 'ELIMINAR',
};

function extraerEntidadDeUrl(url: string): string | null {
  const segmentos = (url || '').split('?')[0].split('/').filter(Boolean);
  const sinApi = segmentos[0] === 'api' ? segmentos.slice(1) : segmentos;
  if (sinApi.length === 0) return null;
  const raiz = sinApi[0].toUpperCase();
  if (['CONSEJOS', 'FAMILIAS', 'MIEMBROS', 'FORMULARIOS', 'CATALOGOS', 'REPORTES'].includes(raiz)) {
    return raiz;
  }
  for (let i = sinApi.length - 1; i >= 0; i--) {
    const n = Number(sinApi[i]);
    if (!(Number.isInteger(n) && n > 0)) return sinApi[i].toUpperCase();
  }
  return null;
}

function resolverAccion(method: string, url: string, body: any): string {
  const path = (url || '').split('?')[0].toLowerCase();
  if (method === 'POST' && path.includes('/formularios/asignar')) return 'ASIGNAR';
  if (method === 'POST' && path.includes('/formularios/responder')) return 'RESPONDER';
  if (method === 'PATCH' && body && typeof body === 'object') {
    const keys = Object.keys(body).filter((k) => body[k] !== undefined);
    if (keys.length === 1 && keys[0] === 'activo') {
      return body.activo ? 'REACTIVAR' : 'DESACTIVAR';
    }
  }
  return ACCION_POR_METODO[method];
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

    const entidad = extraerEntidadDeUrl(originalUrl) || 'SISTEMA';
    const entidadId = extraerIdDeUrl(originalUrl);
    const accion = resolverAccion(method, originalUrl, req.body);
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
