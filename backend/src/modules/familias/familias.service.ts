import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';
import { AlcanceService, esAdmin } from '../../common/auth/alcance.service';

@Injectable()
export class FamiliasService {
  constructor(
    private readonly db: DatabaseService,
    private readonly alcance: AlcanceService,
  ) {}

  private async verificarAcceso(user: any, consejoId: number | null): Promise<boolean> {
    if (esAdmin(user.rol)) return true;
    if (!consejoId) return false;
    return this.alcance.usuarioTieneAcceso(user.id, consejoId);
  }

  async getAll(user: any, page = 1, limit = 10, consejoIdQuery: any = null, activoQuery = 'true') {
    const offset = (page - 1) * limit;
    const consejoId = consejoIdQuery ? parseInt(consejoIdQuery, 10) : null;

    const params: any[] = [limit, offset];
    const where: string[] = [];
    if (activoQuery === 'true') {
      where.push('f.activo = TRUE');
    } else if (activoQuery === 'false') {
      where.push('f.activo = FALSE');
    }

    let sql = `
      SELECT f.*, c.nombre as consejo_nombre,
             (SELECT COUNT(*)::int FROM miembros m WHERE m.familia_id = f.id) as miembros_count,
             (SELECT COUNT(*)::int
                FROM asignaciones a
                INNER JOIN formularios form ON form.id = a.formulario_id AND form.activo = TRUE
               WHERE a.familia_id = f.id
                 AND COALESCE(a.estado, 'pendiente') <> 'completado') as formularios_asignados_count
        FROM familias f
        INNER JOIN consejos_comunales c ON f.consejo_id = c.id AND c.activo = TRUE`;
    let sinAcceso = false;

    let permitidosCache: number[] | null = null;
    if (esAdmin(user.rol)) {
      if (consejoId) {
        params.push(consejoId);
        where.push(`f.consejo_id = $${params.length}`);
      }
    } else {
      permitidosCache = await this.alcance.findConsejoIdsByUsuario(user.id);
      if (permitidosCache.length === 0) {
        sinAcceso = true;
      } else {
        params.push(permitidosCache);
        where.push(`f.consejo_id = ANY($${params.length}::int[])`);
        if (consejoId) {
          params.push(consejoId);
          where.push(`f.consejo_id = $${params.length}`);
        }
      }
    }

    if (where.length > 0) {
      sql += ` WHERE ${where.join(' AND ')}`;
    }

    let data: any[] = [];
    if (!sinAcceso) {
      sql += ` ORDER BY f.id DESC LIMIT $1 OFFSET $2`;
      const res = await this.db.query(sql, params);
      data = res.rows.map((row) => ({
        id: row.id,
        nombre: row.nombre,
        direccion: row.direccion,
        activo: row.activo !== false,
        consejoId: row.consejo_id,
        consejo: row.consejo_id ? { id: row.consejo_id, nombre: row.consejo_nombre } : null,
        miembrosCount: row.miembros_count,
        formulariosAsignadosCount: row.formularios_asignados_count ?? 0,
        created_at: row.created_at,
        updated_at: row.updated_at,
      }));
    }

    const total = sinAcceso ? 0 : await this.count(consejoId, user, permitidosCache, activoQuery);
    return { success: true, data, pagination: { page, limit, total } };
  }

  private async count(
    consejoId: number | null,
    user: any,
    permitidosPrev?: number[] | null,
    activoQuery = 'true',
  ): Promise<number> {
    let sql = `
      SELECT COUNT(*)::int as total
        FROM familias f
        INNER JOIN consejos_comunales c ON f.consejo_id = c.id AND c.activo = TRUE`;
    const params: any[] = [];
    const where: string[] = [];
    if (activoQuery === 'true') {
      where.push('f.activo = TRUE');
    } else if (activoQuery === 'false') {
      where.push('f.activo = FALSE');
    }
    if (esAdmin(user.rol)) {
      if (consejoId) {
        params.push(consejoId);
        where.push(`f.consejo_id = $${params.length}`);
      }
    } else {
      const permitidos = permitidosPrev ?? (await this.alcance.findConsejoIdsByUsuario(user.id));
      if (permitidos.length === 0) return 0;
      params.push(permitidos);
      where.push(`f.consejo_id = ANY($${params.length}::int[])`);
      if (consejoId) {
        params.push(consejoId);
        where.push(`f.consejo_id = $${params.length}`);
      }
    }
    if (where.length > 0) {
      sql += ` WHERE ${where.join(' AND ')}`;
    }
    const res = await this.db.query(sql, params);
    return res.rows[0].total;
  }

  private async findById(id: number, user: any) {
    const params: any[] = [id];
    let sql = `
      SELECT f.*, c.nombre as consejo_nombre
        FROM familias f
        INNER JOIN consejos_comunales c ON f.consejo_id = c.id AND c.activo = TRUE
       WHERE f.id = $1`;
    if (!esAdmin(user.rol)) {
      const permitidos = await this.alcance.findConsejoIdsByUsuario(user.id);
      if (permitidos.length === 0) return null;
      sql += ` AND f.consejo_id = ANY($2::int[])`;
      params.push(permitidos);
    }
    const resFamilia = await this.db.query(sql, params);
    if (resFamilia.rows.length === 0) return null;
    const familia = resFamilia.rows[0];

    const resMiembros = await this.db.query(
      `SELECT id, cedula, nombre, apellido,
              fecha_nacimiento as "fechaNacimiento",
              sexo, telefono, email,
              jefe_familia as "jefeFamilia"
         FROM miembros
        WHERE familia_id = $1
        ORDER BY jefe_familia DESC, id ASC`,
      [id],
    );

    return {
      id: familia.id,
      nombre: familia.nombre,
      direccion: familia.direccion,
      consejoId: familia.consejo_id,
      consejo: familia.consejo_id ? { id: familia.consejo_id, nombre: familia.consejo_nombre } : null,
      miembros: resMiembros.rows,
      created_at: familia.created_at,
    };
  }

  async getById(rawId: any, user: any) {
    const id = Number(rawId);
    const data = Number.isInteger(id) && id > 0 ? await this.findById(id, user) : null;
    if (!data) {
      throw new HttpException({ success: false, message: 'Familia no encontrada' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, data };
  }

  private accesoDenegado() {
    return new HttpException(
      {
        success: false,
        code: 'COUNCIL_ACCESS_DENIED',
        message: 'No tienes acceso al consejo comunal seleccionado',
      },
      HttpStatus.FORBIDDEN,
    );
  }

  async create(body: any, user: any) {
    const { nombre, direccion, consejoId } = body || {};
    if (!nombre || !direccion) {
      throw new HttpException(
        { success: false, message: 'Nombre y dirección son obligatorios' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const cId = consejoId ? parseInt(consejoId, 10) : null;

    if (!(await this.verificarAcceso(user, cId))) throw this.accesoDenegado();

    const res = await this.db.query(
      `INSERT INTO familias (nombre, direccion, consejo_id)
       VALUES ($1, $2, $3)
       RETURNING id, nombre, direccion, consejo_id as "consejoId", created_at`,
      [nombre, direccion, cId],
    );
    return { success: true, data: res.rows[0] };
  }

  async update(rawId: any, body: any, user: any) {
    const id = Number(rawId);
    const { nombre, direccion, consejoId, activo } = body || {};
    const cId = consejoId ? parseInt(consejoId, 10) : null;

    if (!esAdmin(user.rol)) {
      const actual = Number.isInteger(id) && id > 0 ? await this.findById(id, user) : null;
      if (!actual) {
        throw new HttpException({ success: false, message: 'Familia no encontrada' }, HttpStatus.NOT_FOUND);
      }
      if (cId && !(await this.verificarAcceso(user, cId))) throw this.accesoDenegado();
    }

    const res = await this.db.query(
      `UPDATE familias
          SET nombre = COALESCE($1, nombre),
              direccion = COALESCE($2, direccion),
              consejo_id = COALESCE($3, consejo_id),
              activo = COALESCE($4, activo),
              updated_at = CURRENT_TIMESTAMP
        WHERE id = $5
        RETURNING id, nombre, direccion, activo, consejo_id as "consejoId", created_at, updated_at`,
      [nombre ?? null, direccion ?? null, cId, activo !== undefined ? Boolean(activo) : null, id],
    );
    if (res.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Familia no encontrada' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, data: res.rows[0] };
  }

  async delete(rawId: any, user: any) {
    const id = Number(rawId);
    if (!esAdmin(user.rol)) {
      const actual = Number.isInteger(id) && id > 0 ? await this.findById(id, user) : null;
      if (!actual) {
        throw new HttpException({ success: false, message: 'Familia no encontrada' }, HttpStatus.NOT_FOUND);
      }
    }
    const res = await this.db.query('DELETE FROM familias WHERE id = $1', [id]);
    if (res.rowCount === 0) {
      throw new HttpException({ success: false, message: 'Familia no encontrada' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, message: 'Familia eliminada' };
  }
}
