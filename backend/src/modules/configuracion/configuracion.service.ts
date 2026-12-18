import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';
import { AuditService } from '../../common/audit/audit.service';

@Injectable()
export class ConfiguracionService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async getAll() {
    const res = await this.db.query('SELECT clave, valor, descripcion FROM configuracion ORDER BY clave ASC');
    return { success: true, data: res.rows };
  }

  async update(clave: string, valor: any, req: any) {
    if (valor === undefined) {
      throw new HttpException({ success: false, message: 'El valor es requerido' }, HttpStatus.BAD_REQUEST);
    }
    const res = await this.db.query(
      `UPDATE configuracion SET valor = $1 WHERE clave = $2
       RETURNING clave, valor, descripcion`,
      [valor, clave],
    );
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
}
