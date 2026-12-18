import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { DatabaseService } from '../../common/database/database.service';
import { RedisService } from '../../common/cache/redis.service';
import { SESSION_KEY } from '../../common/auth/auth.constants';
import { AuditService } from '../../common/audit/audit.service';
import { PermissionService } from '../../common/auth/permission.service';
import { validarPassword } from '../../common/validators/password';
import {
  CreateUserDto,
  PreguntaSeguridadDto,
  UpdateUserDto,
} from '../auth/dto/auth-usuario.dto';

function badRequest(message: string, extra?: Record<string, any>): HttpException {
  return new HttpException({ success: false, message, ...extra }, HttpStatus.BAD_REQUEST);
}

@Injectable()
export class UsuariosService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly permisos: PermissionService,
  ) {}

  private async revocarSesionesUsuario(usuarioId: number): Promise<void> {
    const rev = await this.db.query(
      'UPDATE sesiones_usuario SET revocada = true WHERE usuario_id = $1 AND revocada = false RETURNING jti',
      [usuarioId],
      { invalidarCache: false },
    );
    for (const row of rev.rows) {
      if (row.jti) await this.redis.del(SESSION_KEY(row.jti));
    }
  }

  private parseId(raw: any): number {
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      throw badRequest('ID de usuario inválido');
    }
    return id;
  }

  private async usuarioO404(id: number) {
    const res = await this.db.query(
      'SELECT id, nombre, email, rol, activo, created_at FROM usuarios WHERE id = $1',
      [id],
    );
    if (res.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Usuario no encontrado' }, HttpStatus.NOT_FOUND);
    }
    return res.rows[0];
  }

  async findAll(page = 1, limit = 50, excludeId: number | null = null) {
    const offset = (page - 1) * limit;
    const [dataRes, totalRes] = await Promise.all([
      this.db.query(
        `SELECT id, nombre, email, rol, activo, created_at, telegram_chat_id
           FROM usuarios
          WHERE ($1::int IS NULL OR id != $1)
          ORDER BY id DESC LIMIT $2 OFFSET $3`,
        [excludeId, limit, offset],
      ),
      this.db.query(
        'SELECT COUNT(*)::int as total FROM usuarios WHERE ($1::int IS NULL OR id != $1)',
        [excludeId],
      ),
    ]);
    return {
      success: true,
      data: dataRes.rows,
      pagination: { page, limit, total: totalRes.rows[0].total },
    };
  }

  async getById(rawId: any) {
    const id = this.parseId(rawId);
    return { success: true, data: await this.usuarioO404(id) };
  }

  async findConsejos(usuarioId: number) {
    const res = await this.db.query(
      `SELECT c.id, c.nombre, c.rif, uc.activo, uc.created_at as "createdAt"
         FROM usuarios_consejos uc
         INNER JOIN consejos_comunales c ON c.id = uc.consejo_id
        WHERE uc.usuario_id = $1 AND uc.activo = TRUE
        ORDER BY c.id`,
      [usuarioId],
    );
    return res.rows;
  }

  async getConsejos(rawId: any) {
    const id = this.parseId(rawId);
    await this.usuarioO404(id);
    return { success: true, data: await this.findConsejos(id) };
  }

  async setConsejos(rawId: any, consejoIds: any[], req: any) {
    const id = this.parseId(rawId);
    await this.usuarioO404(id);
    if (!Array.isArray(consejoIds)) throw badRequest('consejoIds debe ser un arreglo');

    const ids = [...new Set(consejoIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      if (ids.length > 0) {
        const existentes = await client.query(
          'SELECT id FROM consejos_comunales WHERE id = ANY($1::int[])',
          [ids],
        );
        const set = new Set(existentes.rows.map((r) => r.id));
        const invalidos = ids.filter((x) => !set.has(x));
        if (invalidos.length > 0) {
          throw badRequest(`Consejos comunales inválidos: ${invalidos.join(', ')}`, {
            code: 'INVALID_COUNCIL_IDS',
          });
        }
      }
      await client.query('UPDATE usuarios_consejos SET activo = FALSE WHERE usuario_id = $1', [id]);
      for (const consejoId of ids) {
        await client.query(
          `INSERT INTO usuarios_consejos (usuario_id, consejo_id, activo)
           VALUES ($1, $2, TRUE)
           ON CONFLICT (usuario_id, consejo_id) DO UPDATE SET activo = TRUE`,
          [id, consejoId],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    await this.audit.registrar({
      accion: 'ASIGNAR CONSEJOS',
      entidad: 'USUARIO',
      entidadId: id,
      detalle: { consejoIds },
      req,
    });

    return { success: true, data: await this.findConsejos(id) };
  }

  async getPermisos(rawId: any) {
    const id = this.parseId(rawId);
    await this.usuarioO404(id);
    const res = await this.db.query(
      `SELECT p.id, p.modulo, p.accion, up.created_at as "createdAt"
         FROM usuarios_permisos up
         INNER JOIN permisos p ON p.id = up.permiso_id
        WHERE up.usuario_id = $1 AND up.activo = TRUE AND p.activo = TRUE
        ORDER BY p.modulo, p.accion`,
      [id],
    );
    return { success: true, data: res.rows };
  }

  async setPermisos(rawId: any, permisoIds: any[], req: any) {
    const id = this.parseId(rawId);
    await this.usuarioO404(id);
    if (!Array.isArray(permisoIds)) throw badRequest('permisoIds debe ser un arreglo');

    const ids = [...new Set(permisoIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      if (ids.length > 0) {
        const existentes = await client.query('SELECT id FROM permisos WHERE id = ANY($1::int[])', [ids]);
        const set = new Set(existentes.rows.map((r) => r.id));
        const invalidos = ids.filter((x) => !set.has(x));
        if (invalidos.length > 0) {
          throw badRequest(`Permisos inválidos: ${invalidos.join(', ')}`, {
            code: 'INVALID_PERMISSION_IDS',
          });
        }
      }
      await client.query('DELETE FROM usuarios_permisos WHERE usuario_id = $1', [id]);
      for (const permisoId of ids) {
        await client.query(
          `INSERT INTO usuarios_permisos (usuario_id, permiso_id)
           VALUES ($1, $2)
           ON CONFLICT (usuario_id, permiso_id) DO NOTHING`,
          [id, permisoId],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    await this.permisos.invalidar(id);

    await this.audit.registrar({
      accion: 'ASIGNAR PERMISOS',
      entidad: 'USUARIO',
      entidadId: id,
      detalle: { permisoIds },
      req,
    });

    const res = await this.db.query(
      `SELECT p.id, p.modulo, p.accion, up.created_at as "createdAt"
         FROM usuarios_permisos up
         INNER JOIN permisos p ON p.id = up.permiso_id
        WHERE up.usuario_id = $1 AND up.activo = TRUE AND p.activo = TRUE
        ORDER BY p.modulo, p.accion`,
      [id],
    );
    return { success: true, data: res.rows };
  }

  async getPermisosCatalogo() {
    const res = await this.db.query('SELECT id, modulo, accion FROM permisos ORDER BY modulo, accion');
    return { success: true, data: res.rows };
  }

  private async crearPreguntasParaUsuario(usuarioId: number, preguntas?: PreguntaSeguridadDto[]) {
    if (!Array.isArray(preguntas) || preguntas.length === 0) return [];
    const creadas: any[] = [];
    for (const item of preguntas) {
      const preguntaId = parseInt(String(item?.preguntaId), 10);
      const respuesta = (item?.respuesta || '').trim();
      if (!preguntaId || !respuesta) continue;
      const cat = await this.db.query('SELECT id, nombre FROM cat_preguntas_seguridad WHERE id = $1', [preguntaId]);
      if (cat.rows.length === 0) continue;
      const hash = await bcrypt.hash(respuesta.toLowerCase(), 10);
      const res = await this.db.query(
        `INSERT INTO preguntas_seguridad (usuario_id, pregunta_id, pregunta, respuesta)
         VALUES ($1, $2, $3, $4)
         RETURNING id, usuario_id, pregunta_id, pregunta, created_at`,
        [usuarioId, preguntaId, cat.rows[0].nombre, hash],
      );
      creadas.push(res.rows[0]);
    }
    return creadas;
  }

  async register(dto: CreateUserDto, req: any) {
    const { nombre, email, password, rol, activo, preguntasSeguridad } = dto;

    const errores = validarPassword(password);
    if (errores.length > 0) {
      throw badRequest(`La contraseña no cumple los requisitos de seguridad: ${errores.join(', ')}`, {
        errors: errores,
      });
    }

    const existente = await this.db.query('SELECT id FROM usuarios WHERE LOWER(email) = LOWER($1)', [email]);
    if (existente.rows.length > 0) {
      throw badRequest('El correo electrónico ya está registrado');
    }

    const hash = await bcrypt.hash(password, 10);
    const rolFinal = rol || 'vocero';
    const res = await this.db.query(
      `INSERT INTO usuarios (nombre, email, password, rol, activo)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, nombre, email, rol, activo, created_at`,
      [nombre, email, hash, rolFinal, activo !== undefined ? activo : true],
    );
    const nuevo = res.rows[0];

    if (Array.isArray(preguntasSeguridad) && preguntasSeguridad.length > 0) {
      nuevo.preguntasSeguridad = await this.crearPreguntasParaUsuario(nuevo.id, preguntasSeguridad);
    }

    await this.audit.registrar({
      accion: 'REGISTRAR',
      entidad: 'USUARIO',
      entidadId: nuevo.id,
      detalle: { nombre, email, rol: rolFinal, activo },
      req,
    });

    return { success: true, data: nuevo };
  }

  async updateUser(rawId: any, dto: UpdateUserDto, req: any) {
    const id = this.parseId(rawId);
    const { nombre, email, rol, activo, password, preguntasSeguridad } = dto;

    if (password) {
      const errores = validarPassword(password);
      if (errores.length > 0) {
        throw badRequest(`La contraseña no cumple los requisitos de seguridad: ${errores.join(', ')}`, {
          errors: errores,
        });
      }
      const hash = await bcrypt.hash(password, 10);
      await this.db.query('UPDATE usuarios SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [
        hash,
        id,
      ]);
    }

    const res = await this.db.query(
      `UPDATE usuarios
          SET nombre = COALESCE($1, nombre),
              email  = COALESCE($2, email),
              rol    = COALESCE($3, rol),
              activo = COALESCE($4, activo),
              updated_at = CURRENT_TIMESTAMP
        WHERE id = $5
        RETURNING id, nombre, email, rol, activo, created_at`,
      [nombre ?? null, email ?? null, rol ?? null, activo !== undefined ? activo : null, id],
    );
    if (res.rows.length === 0) {
      throw new HttpException(
        { success: false, message: 'Usuario no encontrado o no actualizado' },
        HttpStatus.NOT_FOUND,
      );
    }
    const updated = res.rows[0];

    if (Array.isArray(preguntasSeguridad)) {
      await this.db.query('DELETE FROM preguntas_seguridad WHERE usuario_id = $1', [id]);
      updated.preguntasSeguridad = await this.crearPreguntasParaUsuario(id, preguntasSeguridad);
    }

    await this.permisos.invalidar(id);
    if (activo === false || rol !== undefined || Boolean(password)) {
      await this.revocarSesionesUsuario(id);
    }

    await this.audit.registrar({
      accion: 'MODIFICAR',
      entidad: 'USUARIO',
      entidadId: id,
      detalle: { nombre, email, rol, activo, password: password ? 'actualizada' : undefined },
      req,
    });

    return { success: true, data: updated };
  }

  async deactivateUser(rawId: any, req: any) {
    const id = this.parseId(rawId);
    if (req?.user?.id === id) {
      throw badRequest('No puedes desactivar tu propia cuenta');
    }
    await this.usuarioO404(id);
    await this.db.query('UPDATE usuarios SET activo = false, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [id]);
    await this.permisos.invalidar(id);
    await this.revocarSesionesUsuario(id);
    await this.audit.registrar({
      accion: 'DESACTIVAR',
      entidad: 'USUARIO',
      entidadId: id,
      req,
    });
    return { success: true, message: 'Usuario desactivado' };
  }
}
