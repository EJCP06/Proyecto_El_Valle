import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';

@Injectable()
export class AuditoriaService {
  constructor(private readonly db: DatabaseService) {}

  private construirFiltros(filtros: any) {
    const values: any[] = [];
    const clauses: string[] = [];

    if (filtros.entidad) {
      values.push(filtros.entidad);
      clauses.push(`a.entidad ILIKE $${values.length}`);
    }
    if (filtros.accion) {
      values.push(`%${filtros.accion}%`);
      clauses.push(`a.accion ILIKE $${values.length}`);
    }
    if (filtros.usuarioId) {
      values.push(filtros.usuarioId);
      clauses.push(`a.usuario_id = $${values.length}`);
    }
    if (filtros.search) {
      values.push(`%${filtros.search}%`);
      clauses.push(
        `(u.nombre ILIKE $${values.length} OR u.email ILIKE $${values.length} OR a.entidad ILIKE $${values.length} OR a.accion ILIKE $${values.length})`,
      );
    }
    if (filtros.desde) {
      values.push(filtros.desde);
      clauses.push(`a.created_at >= $${values.length}`);
    }
    if (filtros.hasta) {
      values.push(filtros.hasta);
      clauses.push(`a.created_at <= $${values.length}`);
    }

    return { values, whereClause: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '' };
  }

  async findAll(filtros: any) {
    const { values, whereClause } = this.construirFiltros(filtros);
    values.push(Math.max(1, Number(filtros.limit) || 50));
    values.push(Math.max(0, Number(filtros.offset) || 0));
    const res = await this.db.query(
      `SELECT a.id, a.usuario_id, a.accion, a.entidad, a.entidad_id, a.detalle, a.ip, a.created_at,
              u.nombre AS usuario_nombre, u.email AS usuario_email
         FROM auditoria a
         LEFT JOIN usuarios u ON u.id = a.usuario_id
         ${whereClause}
        ORDER BY a.created_at DESC
        LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return res.rows;
  }

  async count(filtros: any) {
    const { values, whereClause } = this.construirFiltros(filtros);
    const res = await this.db.query(
      `SELECT COUNT(*)::int AS total
         FROM auditoria a
         LEFT JOIN usuarios u ON u.id = a.usuario_id
         ${whereClause}`,
      values,
    );
    return res.rows[0].total;
  }

  async getAll(query: any) {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 50));
    const offset = (page - 1) * limit;
    const filtros = {
      entidad: query.entidad,
      accion: query.accion,
      usuarioId: query.usuarioId ? parseInt(query.usuarioId, 10) : undefined,
      desde: query.desde,
      hasta: query.hasta,
      search: query.search,
      limit,
      offset,
    };
    const [data, total] = await Promise.all([this.findAll(filtros), this.count(filtros)]);
    return { success: true, data, pagination: { page, limit, total } };
  }
}
