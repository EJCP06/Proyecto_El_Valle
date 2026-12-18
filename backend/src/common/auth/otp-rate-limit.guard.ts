import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';

/** Límite de 5 intentos por IP cada 15 minutos para verificación OTP / recuperación. */
@Injectable()
export class OtpRateLimitGuard implements CanActivate {
  private readonly intentos = new Map<string, { count: number; reset: number }>();
  private readonly windowMs = 15 * 60 * 1000;
  private readonly max = 5;

  private limpiarExpirados(ahora: number): void {
    if (this.intentos.size < 500) return;
    for (const [k, v] of this.intentos.entries()) {
      if (v.reset <= ahora) this.intentos.delete(k);
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const ip = req.ip || 'unknown';
    const ahora = Date.now();
    this.limpiarExpirados(ahora);

    const actual = this.intentos.get(ip);
    if (!actual || actual.reset <= ahora) {
      this.intentos.set(ip, { count: 1, reset: ahora + this.windowMs });
      return true;
    }
    actual.count += 1;
    if (actual.count > this.max) {
      throw new HttpException(
        { success: false, message: 'Demasiados intentos de verificación. Intenta de nuevo en 15 minutos.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
