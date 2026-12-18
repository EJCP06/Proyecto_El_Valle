import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse();
    const req = host.switchToHttp().getRequest();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: Record<string, any> = {
      success: false,
      message: 'Ocurrió un error inesperado en el servidor',
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const resp = exception.getResponse();
      if (typeof resp === 'string') {
        body = { success: false, message: resp };
      } else if (resp && typeof resp === 'object') {
        const r = resp as Record<string, any>;
        const mensaje = Array.isArray(r.message) ? r.message.join(', ') : r.message;
        body = { ...r, success: r.success ?? false, message: mensaje ?? exception.message };
        if (Array.isArray(r.message)) body.errors = r.message;
      }
    } else {
      const err = exception as any;
      this.logger.error(`${err?.message ?? 'Internal Server Error'} ${req?.method ?? ''} ${req?.url ?? ''}`, err?.stack);
      if (err?.status || err?.statusCode) {
        status = err.status || err.statusCode;
      }
      // Nunca exponer mensajes internos de PostgreSQL o errores 5xx crudos al cliente
      if (status < 500 && err?.message) {
        body.message = err.message;
      }
    }

    res.status(status).json(body);
  }
}
