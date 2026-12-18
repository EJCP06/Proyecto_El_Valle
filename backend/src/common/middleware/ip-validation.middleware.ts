import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Response } from 'express';
import { isIP } from 'net';
import { DatabaseService } from '../database/database.service';

const CACHE_TTL_MS = 60 * 1000;

function parseCSV(csv: string): Set<string> {
  if (!csv) return new Set();
  return new Set(csv.split(',').map((s) => s.trim()).filter(Boolean));
}

/** Bloqueo y lista blanca de IPs. */
@Injectable()
export class IpValidationMiddleware implements NestMiddleware {
  private cache = { IP_VALIDACION: 'true', IP_BLOQUEADAS: '', IP_PERMITIDAS: '', timestamp: 0 };

  constructor(private readonly db: DatabaseService) {}

  private async cargarConfig() {
    const ahora = Date.now();
    if (ahora - this.cache.timestamp < CACHE_TTL_MS) return this.cache;
    try {
      const rows = await this.db.query(
        `SELECT clave, valor FROM configuracion WHERE clave IN ('IP_VALIDACION','IP_BLOQUEADAS','IP_PERMITIDAS')`,
      );
      const nueva = { ...this.cache, timestamp: ahora };
      for (const r of rows.rows) {
        if (r.clave === 'IP_VALIDACION') nueva.IP_VALIDACION = r.valor;
        else if (r.clave === 'IP_BLOQUEADAS') nueva.IP_BLOQUEADAS = r.valor;
        else if (r.clave === 'IP_PERMITIDAS') nueva.IP_PERMITIDAS = r.valor;
      }
      this.cache = nueva;
    } catch {
      /* usa caché o defaults */
    }
    return this.cache;
  }

  async use(req: any, res: Response, next: NextFunction): Promise<void> {
    const ip = req.ip || 'unknown';

    if (ip === '::1' || ip === '127.0.0.1' || ip.startsWith('::ffff:127.0.0.1')) {
      next();
      return;
    }

    const cfg = await this.cargarConfig();
    if (cfg.IP_VALIDACION !== 'true') {
      next();
      return;
    }

    if (ip === 'unknown' || !isIP(ip)) {
      const permitidas = parseCSV(cfg.IP_PERMITIDAS);
      if (permitidas.size > 0) {
        res.status(403).json({ success: false, code: 'IP_NO_PERMITIDA', message: 'Tu IP no está autorizada' });
        return;
      }
      if (ip !== 'unknown') {
        res.status(400).json({ success: false, code: 'IP_INVALIDA', message: 'Dirección IP no válida' });
        return;
      }
      next();
      return;
    }

    if (parseCSV(cfg.IP_BLOQUEADAS).has(ip)) {
      res.status(403).json({ success: false, code: 'IP_BLOQUEADA', message: 'Tu IP está bloqueada' });
      return;
    }
    const permitidas = parseCSV(cfg.IP_PERMITIDAS);
    if (permitidas.size > 0 && !permitidas.has(ip)) {
      res.status(403).json({ success: false, code: 'IP_NO_PERMITIDA', message: 'Tu IP no está autorizada' });
      return;
    }
    next();
  }
}
