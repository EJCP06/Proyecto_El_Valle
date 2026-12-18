import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';
import { AlcanceService, esAdmin } from '../../common/auth/alcance.service';

@Injectable()
export class ConsejosService {
  constructor(
    private readonly db: DatabaseService,
    private readonly alcance: AlcanceService,
  ) {}

  private parseId(raw: any): number {
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      throw new HttpException({ success: false, message: 'ID de consejo inválido' }, HttpStatus.BAD_REQUEST);
    }
    return id;
  }

  async getAll(user: any, page = 1, limit = 10, soloActivos = false) {
    const offset = (page - 1) * limit;
    const params: any[] = [limit, offset];
    let sql = `SELECT c.* FROM consejos_comunales c`;
    if (!esAdmin(user.rol)) {
      sql += `
        INNER JOIN usuarios_consejos uc
          ON uc.consejo_id = c.id AND uc.usuario_id = $3 AND uc.activo = TRUE`;
      params.push(user.id);
    }
    if (soloActivos) {
      sql += ` WHERE c.activo = TRUE`;
    }
    sql += ` ORDER BY c.id DESC LIMIT $1 OFFSET $2`;
    const dataRes = await this.db.query(sql, params);

    const countParams: any[] = [];
    let countSql = `SELECT COUNT(*)::int AS total FROM consejos_comunales c`;
    if (!esAdmin(user.rol)) {
      countSql += `
        INNER JOIN usuarios_consejos uc
          ON uc.consejo_id = c.id AND uc.usuario_id = $1 AND uc.activo = TRUE`;
      countParams.push(user.id);
    }
    if (soloActivos) {
      countSql += ` WHERE c.activo = TRUE`;
    }
    const countRes = await this.db.query(countSql, countParams);

    return {
      success: true,
      data: dataRes.rows,
      pagination: { page, limit, total: countRes.rows[0].total },
    };
  }

  async getById(rawId: any, user: any) {
    const id = this.parseId(rawId);
    const params: any[] = [id];
    let sql = `SELECT c.* FROM consejos_comunales c WHERE c.id = $1`;
    if (!esAdmin(user.rol)) {
      sql += `
        AND EXISTS (
          SELECT 1 FROM usuarios_consejos uc
           WHERE uc.usuario_id = $2 AND uc.consejo_id = c.id AND uc.activo = TRUE
        )`;
      params.push(user.id);
    }
    const res = await this.db.query(sql, params);
    if (res.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Consejo comunal no encontrado' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, data: res.rows[0] };
  }

  async create(body: any) {
    const { nombre, rif, direccion, parroquia, municipio, estado, telefono, email } = body || {};
    if (!nombre || !rif || !direccion || !parroquia || !municipio || !estado) {
      throw new HttpException({ success: false, message: 'Faltan campos obligatorios' }, HttpStatus.BAD_REQUEST);
    }
    try {
      const res = await this.db.query(
        `INSERT INTO consejos_comunales (nombre, rif, direccion, parroquia, municipio, estado, telefono, email)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [nombre, rif, direccion, parroquia, municipio, estado, telefono, email],
      );
      return { success: true, data: res.rows[0] };
    } catch (error: any) {
      if (error?.code === '23505') {
        throw new HttpException(
          { success: false, message: 'Ya existe un consejo comunal con ese RIF' },
          HttpStatus.BAD_REQUEST,
        );
      }
      throw error;
    }
  }

  async update(rawId: any, body: any, user: any) {
    const id = this.parseId(rawId);
    await this.getById(id, user);
    const { nombre, rif, direccion, parroquia, municipio, estado, telefono, email, activo } = body || {};
    try {
      const res = await this.db.query(
        `UPDATE consejos_comunales
            SET nombre = COALESCE($1, nombre),
                rif = COALESCE($2, rif),
                direccion = COALESCE($3, direccion),
                parroquia = COALESCE($4, parroquia),
                municipio = COALESCE($5, municipio),
                estado = COALESCE($6, estado),
                telefono = COALESCE($7, telefono),
                email = COALESCE($8, email),
                activo = COALESCE($9, activo)
          WHERE id = $10
          RETURNING *`,
        [nombre, rif, direccion, parroquia, municipio, estado, telefono, email, activo ?? null, id],
      );
      if (res.rows.length === 0) {
        throw new HttpException({ success: false, message: 'Consejo comunal no encontrado' }, HttpStatus.NOT_FOUND);
      }
      return { success: true, data: res.rows[0] };
    } catch (error: any) {
      if (error?.code === '23505') {
        throw new HttpException(
          { success: false, message: 'Ya existe un consejo comunal con ese RIF' },
          HttpStatus.BAD_REQUEST,
        );
      }
      throw error;
    }
  }

  async delete(rawId: any, user: any) {
    const id = this.parseId(rawId);
    await this.getById(id, user);
    await this.db.query('DELETE FROM consejos_comunales WHERE id = $1', [id]);
    return { success: true, message: 'Consejo comunal eliminado' };
  }
}
