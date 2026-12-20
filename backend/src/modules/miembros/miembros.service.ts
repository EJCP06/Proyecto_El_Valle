import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';
import { esAdmin } from '../../common/auth/alcance.service';

const COLUMNS = `id, familia_id as "familiaId", cedula, nombre, apellido,
  fecha_nacimiento as "fechaNacimiento", sexo, telefono, email,
  jefe_familia as "jefeFamilia", parentesco, estado_civil as "estadoCivil",
  nivel_educativo as "nivelEducativo", ocupacion,
  COALESCE(datos_extra, '{}'::jsonb) as "datosExtra",
  created_at, updated_at`;

@Injectable()
export class MiembrosService {
  constructor(private readonly db: DatabaseService) {}

  private async familiaTieneAcceso(familiaId: number, user: any): Promise<boolean> {
    if (esAdmin(user.rol)) return true;
    const res = await this.db.query(
      `SELECT 1 FROM familias f
        WHERE f.id = $1
          AND f.consejo_id IN (
            SELECT uc.consejo_id FROM usuarios_consejos uc
             WHERE uc.usuario_id = $2 AND uc.activo = TRUE
          )
        LIMIT 1`,
      [familiaId, user.id],
    );
    return res.rowCount > 0;
  }

  private accesoDenegado() {
    return new HttpException(
      { success: false, code: 'FAMILY_ACCESS_DENIED', message: 'No tienes acceso a la familia seleccionada' },
      HttpStatus.FORBIDDEN,
    );
  }

  private duplicadoCedula() {
    return new HttpException(
      { success: false, message: 'Ya existe un miembro registrado con esa cédula.' },
      HttpStatus.CONFLICT,
    );
  }

  async getAll(user: any, familiaIdQuery: any) {
    if (!familiaIdQuery) {
      throw new HttpException({ success: false, message: 'familiaId es requerido' }, HttpStatus.BAD_REQUEST);
    }
    const familiaId = parseInt(familiaIdQuery, 10);
    if (!Number.isInteger(familiaId) || !(await this.familiaTieneAcceso(familiaId, user))) {
      throw new HttpException(
        { success: false, code: 'FAMILY_ACCESS_DENIED', message: 'No tienes acceso a esta familia' },
        HttpStatus.FORBIDDEN,
      );
    }
    const res = await this.db.query(
      `SELECT ${COLUMNS} FROM miembros
        WHERE familia_id = $1
        ORDER BY jefe_familia DESC, id ASC`,
      [familiaId],
    );
    return { success: true, data: res.rows };
  }

  private async findById(id: number, user: any) {
    const res = await this.db.query(
      `SELECT ${COLUMNS} FROM miembros m
        WHERE m.id = $1
          ${
            !esAdmin(user.rol)
              ? `AND EXISTS (
                   SELECT 1 FROM familias f
                    WHERE f.id = m.familia_id
                      AND f.consejo_id IN (
                        SELECT uc.consejo_id FROM usuarios_consejos uc
                         WHERE uc.usuario_id = $2 AND uc.activo = TRUE
                      )
                 )`
              : ''
          }`,
      esAdmin(user.rol) ? [id] : [id, user.id],
    );
    return res.rows[0] || null;
  }

  async getById(rawId: any, user: any) {
    const id = Number(rawId);
    const data = Number.isInteger(id) && id > 0 ? await this.findById(id, user) : null;
    if (!data) {
      throw new HttpException({ success: false, message: 'Miembro no encontrado' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, data };
  }

  async create(body: any, user: any) {
    const {
      familiaId, cedula, nombre, apellido, fechaNacimiento, sexo, telefono, email,
      jefeFamilia, parentesco, estadoCivil, nivelEducativo, ocupacion, datosExtra,
    } = body || {};

    if (!familiaId || !cedula || !nombre || !apellido) {
      throw new HttpException({ success: false, message: 'Faltan campos obligatorios' }, HttpStatus.BAD_REQUEST);
    }
    const famId = parseInt(familiaId, 10);
    if (!(await this.familiaTieneAcceso(famId, user))) throw this.accesoDenegado();
    const esJefe = jefeFamilia === true || jefeFamilia === 'true';
    const extraObj =
      datosExtra && typeof datosExtra === 'object' && !Array.isArray(datosExtra) ? datosExtra : {};

    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      if (esJefe) {
        await client.query(
          `UPDATE miembros SET jefe_familia = FALSE, updated_at = CURRENT_TIMESTAMP
            WHERE familia_id = $1 AND jefe_familia = TRUE`,
          [famId],
        );
      }
      const res = await client.query(
        `INSERT INTO miembros (
           familia_id, cedula, nombre, apellido, fecha_nacimiento, sexo,
           telefono, email, jefe_familia, parentesco, estado_civil,
           nivel_educativo, ocupacion, datos_extra
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING ${COLUMNS}`,
        [
          famId, cedula, nombre, apellido, fechaNacimiento, sexo,
          telefono, email, esJefe, parentesco, estadoCivil,
          nivelEducativo, ocupacion, JSON.stringify(extraObj),
        ],
      );
      await client.query('COMMIT');
      return { success: true, data: res.rows[0] };
    } catch (error: any) {
      await client.query('ROLLBACK');
      if (error?.code === '23505' && error?.constraint === 'miembros_cedula_key') {
        throw this.duplicadoCedula();
      }
      if (error?.code === '23505' && error?.constraint === 'uq_miembros_un_jefe_por_familia') {
        throw new HttpException(
          { success: false, message: 'La familia ya tiene un jefe de familia asignado' },
          HttpStatus.BAD_REQUEST,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async update(rawId: any, body: any, user: any) {
    const id = Number(rawId);
    const current = Number.isInteger(id) && id > 0 ? await this.findById(id, user) : null;
    if (!current) {
      throw new HttpException({ success: false, message: 'Miembro no encontrado' }, HttpStatus.NOT_FOUND);
    }

    const {
      cedula, nombre, apellido, fechaNacimiento, sexo, telefono, email,
      jefeFamilia, familiaId, parentesco, estadoCivil, nivelEducativo, ocupacion, datosExtra,
    } = body || {};

    const famId = familiaId ? parseInt(familiaId, 10) : current.familiaId;
    if (!(await this.familiaTieneAcceso(famId, user))) throw this.accesoDenegado();

    const esJefe = jefeFamilia !== undefined ? jefeFamilia === true || jefeFamilia === 'true' : undefined;
    const nuevoFamId = familiaId ? parseInt(familiaId, 10) : null;
    const extraJson =
      datosExtra !== undefined && datosExtra && typeof datosExtra === 'object' && !Array.isArray(datosExtra)
        ? JSON.stringify(datosExtra)
        : null;
    const seraJefeEnDestino =
      esJefe === true || (esJefe === undefined && Boolean(current.jefeFamilia) && nuevoFamId !== null && nuevoFamId !== current.familiaId);

    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      if (seraJefeEnDestino) {
        await client.query(
          `UPDATE miembros SET jefe_familia = FALSE, updated_at = CURRENT_TIMESTAMP
            WHERE familia_id = $1 AND jefe_familia = TRUE AND id <> $2`,
          [famId, id],
        );
      }
      const res = await client.query(
        `UPDATE miembros SET
           cedula = COALESCE($1, cedula),
           nombre = COALESCE($2, nombre),
           apellido = COALESCE($3, apellido),
           fecha_nacimiento = COALESCE($4, fecha_nacimiento),
           sexo = COALESCE($5, sexo),
           telefono = COALESCE($6, telefono),
           email = COALESCE($7, email),
           jefe_familia = COALESCE($8, jefe_familia),
           familia_id = COALESCE($9, familia_id),
           parentesco = COALESCE($10, parentesco),
           estado_civil = COALESCE($11, estado_civil),
           nivel_educativo = COALESCE($12, nivel_educativo),
           ocupacion = COALESCE($13, ocupacion),
           datos_extra = COALESCE($14::jsonb, datos_extra),
           updated_at = CURRENT_TIMESTAMP
         WHERE id = $15
         RETURNING ${COLUMNS}`,
        [
          cedula, nombre, apellido, fechaNacimiento, sexo, telefono, email,
          esJefe !== undefined ? esJefe : null, nuevoFamId, parentesco,
          estadoCivil, nivelEducativo, ocupacion, extraJson, id,
        ],
      );
      await client.query('COMMIT');
      return { success: true, data: res.rows[0] };
    } catch (error: any) {
      await client.query('ROLLBACK');
      if (error?.code === '23505' && error?.constraint === 'miembros_cedula_key') {
        throw this.duplicadoCedula();
      }
      if (error?.code === '23505' && error?.constraint === 'uq_miembros_un_jefe_por_familia') {
        throw new HttpException(
          { success: false, message: 'La familia ya tiene un jefe de familia asignado' },
          HttpStatus.BAD_REQUEST,
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async delete(rawId: any, user: any) {
    const id = Number(rawId);
    const current = Number.isInteger(id) && id > 0 ? await this.findById(id, user) : null;
    if (!current) {
      throw new HttpException({ success: false, message: 'Miembro no encontrado' }, HttpStatus.NOT_FOUND);
    }
    await this.db.query('DELETE FROM miembros WHERE id = $1', [id]);
    return { success: true, message: 'Miembro de familia eliminado' };
  }
}
