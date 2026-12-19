import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';
import { AuditService } from '../../common/audit/audit.service';
import { BackupService } from '../backup/backup.service';

const CLAVES_SEGURIDAD_UPSERT: Record<string, string> = {
  NOTIFICAR_BLOQUEO_RECURRENTE: 'Notificar al administrador en caso de bloqueo recurrente de IP',
  IP_PERMITIDAS: 'Lista blanca de direcciones IP permitidas (separadas por coma)',
};

@Injectable()
export class ConfiguracionService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly backup: BackupService,
  ) {}

  async getAll() {
    const res = await this.db.query('SELECT clave, valor, descripcion FROM configuracion ORDER BY clave ASC');
    return { success: true, data: res.rows };
  }

  async update(clave: string, valor: any, req: any) {
    if (valor === undefined) {
      throw new HttpException({ success: false, message: 'El valor es requerido' }, HttpStatus.BAD_REQUEST);
    }
    let res = await this.db.query(
      `UPDATE configuracion SET valor = $1 WHERE clave = $2
       RETURNING clave, valor, descripcion`,
      [valor, clave],
    );
    if (res.rows.length === 0 && CLAVES_SEGURIDAD_UPSERT[clave]) {
      res = await this.db.query(
        `INSERT INTO configuracion (clave, valor, descripcion)
         VALUES ($1, $2, $3)
         ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor
         RETURNING clave, valor, descripcion`,
        [clave, valor, CLAVES_SEGURIDAD_UPSERT[clave]],
      );
    }
    if (res.rows.length === 0) {
      throw new HttpException(
        { success: false, message: 'Clave de configuración no encontrada' },
        HttpStatus.NOT_FOUND,
      );
    }

    await this.audit.registrar({
      accion: 'MODIFICAR',
      entidad: 'CONFIGURACIÓN',
      detalle: { clave, valor },
      req,
    });

    return { success: true, data: res.rows[0] };
  }

  async getIpIntentos() {
    const res = await this.db.query(
      `SELECT ip, intentos_fallidos, bloqueada_hasta, creado_en, actualizado_en
         FROM ip_intentos
        ORDER BY actualizado_en DESC`,
    );
    return { success: true, data: res.rows };
  }

  async desbloquearIp(ip: string, req: any) {
    await this.db.query('DELETE FROM ip_intentos WHERE ip = $1', [ip]);
    await this.audit.registrar({
      accion: 'DESBLOQUEAR IP',
      entidad: 'CONFIGURACIÓN',
      detalle: { ip },
      req,
    });
    return { success: true, message: 'IP desbloqueada' };
  }

  async getNotificacionesSeguridad() {
    const notificaciones: any[] = [];
    const ahora = Date.now();

    // 1. Recordatorio mensual de respaldo de base de datos (cada 30 días o si no existe ninguno)
    try {
      const statsBackup = this.backup.estadisticas();
      const ultimo = statsBackup.ultimo_backup;
      const mesActual = new Date().toISOString().slice(0, 7); // YYYY-MM

      if (!ultimo) {
        notificaciones.push({
          id: `backup-mensual-inicial-${mesActual}`,
          titulo: 'Respaldo mensual pendiente',
          mensaje: 'Aún no existe ningún respaldo de la base de datos. Haz clic aquí para crear el respaldo del mes.',
          fecha: new Date().toISOString(),
          tipo: 'backup',
          ruta: '/app/backup',
          activa: true,
        });
      } else {
        const diasTranscurridos = Math.floor(
          (ahora - new Date(ultimo.creado_en).getTime()) / (1000 * 60 * 60 * 24),
        );
        if (diasTranscurridos >= 30) {
          notificaciones.push({
            id: `backup-mensual-${mesActual}`,
            titulo: 'Recordatorio de respaldo mensual',
            mensaje: `Han pasado ${diasTranscurridos} días desde el último respaldo (${ultimo.archivo}). Te recomendamos generar el respaldo de este mes.`,
            fecha: new Date().toISOString(),
            tipo: 'backup',
            ruta: '/app/backup',
            activa: true,
          });
        }
      }
    } catch {
      /* si falla lectura de carpeta backups no bloquea las demás notificaciones */
    }

    // 2. Alertas de bloqueo recurrente de IPs
    const cfgRes = await this.db.query(
      `SELECT clave, valor FROM configuracion WHERE clave IN ('NOTIFICAR_BLOQUEO_RECURRENTE', 'MAX_INTENTOS_LOGIN')`,
    );
    const notificar = (cfgRes.rows.find((r) => r.clave === 'NOTIFICAR_BLOQUEO_RECURRENTE')?.valor ?? 'true') === 'true';
    if (notificar) {
      const maxIntentos = Math.max(
        1,
        parseInt(cfgRes.rows.find((r) => r.clave === 'MAX_INTENTOS_LOGIN')?.valor ?? '3', 10) || 3,
      );

      const res = await this.db.query(
        `SELECT ip, intentos_fallidos, bloqueada_hasta, actualizado_en
           FROM ip_intentos
          WHERE bloqueada_hasta IS NOT NULL OR intentos_fallidos >= $1
          ORDER BY actualizado_en DESC
          LIMIT 20`,
        [maxIntentos],
        { cache: false },
      );

      for (const r of res.rows) {
        const activa = !!r.bloqueada_hasta && new Date(r.bloqueada_hasta).getTime() > ahora;
        notificaciones.push({
          id: `ip-lock-${r.ip}-${new Date(r.actualizado_en).getTime()}`,
          titulo: activa ? 'Bloqueo activo de IP' : 'Bloqueo recurrente de IP',
          mensaje: `La IP ${r.ip} registró ${r.intentos_fallidos} intentos fallidos de inicio de sesión y fue bloqueada temporalmente.`,
          fecha: r.actualizado_en,
          tipo: 'seguridad',
          ruta: '/app/seguridad-red',
          activa,
        });
      }
    }

    return { success: true, data: notificaciones };
  }
}
