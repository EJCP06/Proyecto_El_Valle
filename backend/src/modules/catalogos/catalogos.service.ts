import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';

const TABLAS: Record<string, string> = {
  parentescos: 'cat_parentescos',
  'estados-civiles': 'cat_estados_civiles',
  'niveles-educativos': 'cat_niveles_educativos',
  ocupaciones: 'cat_ocupaciones',
  'tipos-vivienda': 'cat_tipos_vivienda',
  'tipos-discapacidad': 'cat_tipos_discapacidad',
  'preguntas-seguridad': 'cat_preguntas_seguridad',
};

@Injectable()
export class CatalogosService {
  constructor(private readonly db: DatabaseService) {}

  private tabla(slug: string): string {
    const tabla = Object.prototype.hasOwnProperty.call(TABLAS, slug) ? TABLAS[slug] : null;
    if (!tabla) {
      throw new HttpException({ success: false, message: 'Catálogo no encontrado' }, HttpStatus.NOT_FOUND);
    }
    return tabla;
  }

  async getAll(slug: string) {
    const tabla = this.tabla(slug);
    const res = await this.db.query(`SELECT id, nombre, activo FROM ${tabla} ORDER BY id ASC`);
    return { success: true, data: res.rows };
  }

  async getActive(slug: string) {
    const tabla = this.tabla(slug);
    const res = await this.db.query(`SELECT id, nombre FROM ${tabla} WHERE activo = true ORDER BY nombre ASC`);
    return { success: true, data: res.rows };
  }

  async create(slug: string, nombre: any) {
    const tabla = this.tabla(slug);
    if (!nombre) {
      throw new HttpException({ success: false, message: 'El nombre es requerido' }, HttpStatus.BAD_REQUEST);
    }
    try {
      const res = await this.db.query(
        `INSERT INTO ${tabla} (nombre) VALUES ($1) RETURNING id, nombre, activo`,
        [nombre],
      );
      return { success: true, data: res.rows[0] };
    } catch (error: any) {
      if (error?.code === '23505') {
        throw new HttpException(
          { success: false, message: 'El valor ya existe en este catálogo' },
          HttpStatus.BAD_REQUEST,
        );
      }
      throw error;
    }
  }

  async update(slug: string, rawId: any, body: any) {
    const tabla = this.tabla(slug);
    const id = parseInt(rawId, 10);
    const { nombre, activo } = body || {};
    const res = await this.db.query(
      `UPDATE ${tabla}
          SET nombre = COALESCE($1, nombre),
              activo = COALESCE($2, activo)
        WHERE id = $3
        RETURNING id, nombre, activo`,
      [nombre ?? null, activo !== undefined ? activo : null, Number.isInteger(id) ? id : -1],
    );
    if (res.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Registro no encontrado' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, data: res.rows[0] };
  }

  async delete(slug: string, rawId: any) {
    const tabla = this.tabla(slug);
    const id = parseInt(rawId, 10);
    if (Number.isInteger(id)) {
      await this.db.query(`DELETE FROM ${tabla} WHERE id = $1`, [id]);
    }
    return { success: true, message: 'Registro eliminado' };
  }
}
