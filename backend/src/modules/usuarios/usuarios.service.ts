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

  private async revocarSesionesUsuario(usuarioId: number, motivo: string | null = null): Promise<void> {
    const rev = await this.db.query(
      'UPDATE sesiones_usuario SET revocada = true, motivo_revocacion = $2 WHERE usuario_id = $1 AND revocada = false RETURNING jti',
      [usuarioId, motivo],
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
      `SELECT id, nombre, nombres, apellidos,
              tipo_documento as "tipoDocumento", cedula,
              email, telefono, rol, activo, created_at
         FROM usuarios WHERE id = $1`,
      [id],
    );
    if (res.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Usuario no encontrado' }, HttpStatus.NOT_FOUND);
    }
    return res.rows[0];
  }

  async findAll(page = 1, limit = 50, excludeId: number | null = null, caller?: any) {
    const offset = (page - 1) * limit;
    const esAdminCaller = !caller || String(caller.rol || '').toLowerCase() === 'administrador';

    if (esAdminCaller) {
      const [dataRes, totalRes] = await Promise.all([
        this.db.query(
          `SELECT id, nombre, nombres, apellidos,
                  tipo_documento as "tipoDocumento", cedula,
                  email, telefono, rol, activo, created_at, telegram_chat_id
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

    // Coordinador: solo ve usuarios no-admin que pertenezcan a alguno de sus consejos activos
    const [dataRes, totalRes] = await Promise.all([
      this.db.query(
        `SELECT DISTINCT u.id, u.nombre, u.nombres, u.apellidos,
                u.tipo_documento as "tipoDocumento", u.cedula,
                u.email, u.telefono, u.rol, u.activo, u.created_at, u.telegram_chat_id
           FROM usuarios u
           INNER JOIN usuarios_consejos uc ON uc.usuario_id = u.id AND uc.activo = TRUE
           INNER JOIN usuarios_consejos mine ON mine.consejo_id = uc.consejo_id AND mine.usuario_id = $1 AND mine.activo = TRUE
           INNER JOIN consejos_comunales c ON c.id = uc.consejo_id AND c.activo = TRUE
          WHERE u.rol <> 'administrador'
            AND ($2::int IS NULL OR u.id != $2)
          ORDER BY u.id DESC LIMIT $3 OFFSET $4`,
        [caller.id, excludeId, limit, offset],
      ),
      this.db.query(
        `SELECT COUNT(DISTINCT u.id)::int as total
           FROM usuarios u
           INNER JOIN usuarios_consejos uc ON uc.usuario_id = u.id AND uc.activo = TRUE
           INNER JOIN usuarios_consejos mine ON mine.consejo_id = uc.consejo_id AND mine.usuario_id = $1 AND mine.activo = TRUE
           INNER JOIN consejos_comunales c ON c.id = uc.consejo_id AND c.activo = TRUE
          WHERE u.rol <> 'administrador'
            AND ($2::int IS NULL OR u.id != $2)`,
        [caller.id, excludeId],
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

  private async sincronizarConsejosUsuario(usuarioId: number, consejoIds: any[], caller?: any): Promise<void> {
    const ids = [...new Set(consejoIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    const esAdminCaller = !caller || String(caller.rol || '').toLowerCase() === 'administrador';

    if (!esAdminCaller && ids.length > 0) {
      const misConsejosRes = await this.db.query(
        `SELECT uc.consejo_id
           FROM usuarios_consejos uc
           INNER JOIN consejos_comunales c ON c.id = uc.consejo_id AND c.activo = TRUE
          WHERE uc.usuario_id = $1 AND uc.activo = TRUE`,
        [caller.id],
      );
      const permitidos = new Set(misConsejosRes.rows.map((r) => r.consejo_id));
      const fueraAlcance = ids.filter((x) => !permitidos.has(x));
      if (fueraAlcance.length > 0) {
        throw new HttpException(
          { success: false, message: 'Solo puedes asignar consejos comunales donde tú tienes jurisdicción' },
          HttpStatus.FORBIDDEN,
        );
      }
    }

    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      if (ids.length > 0) {
        const existentes = await client.query(
          'SELECT id FROM consejos_comunales WHERE id = ANY($1::int[]) AND activo = TRUE',
          [ids],
        );
        const set = new Set(existentes.rows.map((r) => r.id));
        const invalidos = ids.filter((x) => !set.has(x));
        if (invalidos.length > 0) {
          throw badRequest(`Consejos comunales inválidos o inactivos: ${invalidos.join(', ')}`, {
            code: 'INVALID_COUNCIL_IDS',
          });
        }
      }
      await client.query('UPDATE usuarios_consejos SET activo = FALSE WHERE usuario_id = $1', [usuarioId]);
      for (const consejoId of ids) {
        await client.query(
          `INSERT INTO usuarios_consejos (usuario_id, consejo_id, activo)
           VALUES ($1, $2, TRUE)
           ON CONFLICT (usuario_id, consejo_id) DO UPDATE SET activo = TRUE`,
          [usuarioId, consejoId],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async setConsejos(rawId: any, consejoIds: any[], req: any) {
    const id = this.parseId(rawId);
    await this.usuarioO404(id);
    if (!Array.isArray(consejoIds)) throw badRequest('consejoIds debe ser un arreglo');

    await this.sincronizarConsejosUsuario(id, consejoIds, req?.user);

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
    await this.revocarSesionesUsuario(id, 'PERMISSIONS_UPDATED');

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
    const {
      nombre,
      nombres,
      apellidos,
      tipoDocumento,
      cedula,
      email,
      telefono,
      password,
      rol,
      activo,
      preguntasSeguridad,
      consejoIds,
    } = dto;
    const caller = req?.user;
    const esAdminCaller = !caller || String(caller.rol || '').toLowerCase() === 'administrador';

    const nombresLimpio = (nombres ?? '').trim();
    const apellidosLimpio = (apellidos ?? '').trim();
    const nombreCompleto =
      [nombresLimpio, apellidosLimpio].filter(Boolean).join(' ').trim() || (nombre ?? '').trim();
    if (!nombreCompleto) {
      throw badRequest('Nombres y apellidos son requeridos');
    }

    const cedulaLimpia = (cedula ?? '').trim() || null;
    const tipoDocLimpio = cedulaLimpia ? (tipoDocumento || 'V').toUpperCase() : (tipoDocumento || null);
    if (tipoDocLimpio && !['V', 'E', 'P'].includes(tipoDocLimpio)) {
      throw badRequest('El tipo de documento debe ser V, E o P');
    }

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

    const rolFinal = rol || 'vocero';
    if (!esAdminCaller && rolFinal === 'administrador') {
      throw new HttpException(
        { success: false, message: 'No tienes permiso para crear usuarios administradores' },
        HttpStatus.FORBIDDEN,
      );
    }

    const telefonoLimpio = (telefono ?? '').trim() || null;

    const hash = await bcrypt.hash(password, 10);
    let res;
    try {
      res = await this.db.query(
        `INSERT INTO usuarios (nombre, nombres, apellidos, tipo_documento, cedula, email, telefono, password, rol, activo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, nombre, nombres, apellidos, tipo_documento as "tipoDocumento", cedula, email, telefono, rol, activo, created_at`,
        [
          nombreCompleto,
          nombresLimpio || nombreCompleto,
          apellidosLimpio,
          tipoDocLimpio,
          cedulaLimpia,
          email,
          telefonoLimpio,
          hash,
          rolFinal,
          activo !== undefined ? activo : true,
        ],
      );
    } catch (err: any) {
      if (err?.code === '23505') {
        throw badRequest('Ya existe un usuario registrado con ese correo o documento de identidad');
      }
      throw err;
    }
    const nuevo = res.rows[0];

    if (rolFinal !== 'administrador' && Array.isArray(consejoIds) && consejoIds.length > 0) {
      await this.sincronizarConsejosUsuario(nuevo.id, consejoIds, caller);
    }

    if (Array.isArray(preguntasSeguridad) && preguntasSeguridad.length > 0) {
      nuevo.preguntasSeguridad = await this.crearPreguntasParaUsuario(nuevo.id, preguntasSeguridad);
    }

    await this.audit.registrar({
      accion: 'REGISTRAR',
      entidad: 'USUARIO',
      entidadId: nuevo.id,
      detalle: {
        nombre: nombreCompleto,
        nombres: nombresLimpio,
        apellidos: apellidosLimpio,
        tipoDocumento: tipoDocLimpio,
        cedula: cedulaLimpia,
        email,
        rol: rolFinal,
        activo,
        consejoIds,
      },
      req,
    });

    return { success: true, data: nuevo };
  }

  async updateUser(rawId: any, dto: UpdateUserDto, req: any) {
    const id = this.parseId(rawId);
    const {
      nombre,
      nombres,
      apellidos,
      tipoDocumento,
      cedula,
      email,
      telefono,
      rol,
      activo,
      password,
      preguntasSeguridad,
      consejoIds,
    } = dto;
    const caller = req?.user;
    const esAdminCaller = !caller || String(caller.rol || '').toLowerCase() === 'administrador';

    const actual = await this.usuarioO404(id);
    if (!esAdminCaller) {
      if (actual.rol === 'administrador' || rol === 'administrador') {
        throw new HttpException(
          { success: false, message: 'No tienes permiso para modificar o asignar el rol de administrador' },
          HttpStatus.FORBIDDEN,
        );
      }
    }

    const nombresFinal = nombres !== undefined ? nombres.trim() : actual.nombres;
    const apellidosFinal = apellidos !== undefined ? apellidos.trim() : actual.apellidos;
    const nombreFinal =
      nombres !== undefined || apellidos !== undefined
        ? [nombresFinal, apellidosFinal].filter(Boolean).join(' ').trim() || actual.nombre
        : nombre ?? actual.nombre;

    const cedulaFinal = cedula !== undefined ? (cedula.trim() || null) : actual.cedula;
    const telefonoFinal = telefono !== undefined ? (telefono.trim() || null) : actual.telefono;
    const tipoDocFinal =
      tipoDocumento !== undefined
        ? (tipoDocumento ? tipoDocumento.toUpperCase() : null)
        : actual.tipoDocumento;
    if (tipoDocFinal && !['V', 'E', 'P'].includes(tipoDocFinal)) {
      throw badRequest('El tipo de documento debe ser V, E o P');
    }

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

    let res;
    try {
      res = await this.db.query(
        `UPDATE usuarios
            SET nombre         = COALESCE($1, nombre),
                nombres        = $2,
                apellidos      = $3,
                tipo_documento = $4,
                cedula         = $5,
                email          = COALESCE($6, email),
                telefono       = $7,
                rol            = COALESCE($8, rol),
                activo         = COALESCE($9, activo),
                updated_at     = CURRENT_TIMESTAMP
          WHERE id = $10
          RETURNING id, nombre, nombres, apellidos, tipo_documento as "tipoDocumento", cedula, email, telefono, rol, activo, created_at`,
        [
          nombreFinal,
          nombresFinal,
          apellidosFinal,
          cedulaFinal ? (tipoDocFinal || 'V') : tipoDocFinal,
          cedulaFinal,
          email ?? null,
          telefonoFinal,
          rol ?? null,
          activo !== undefined ? activo : null,
          id,
        ],
      );
    } catch (err: any) {
      if (err?.code === '23505') {
        throw badRequest('Ya existe un usuario registrado con ese correo o documento de identidad');
      }
      throw err;
    }
    if (res.rows.length === 0) {
      throw new HttpException(
        { success: false, message: 'Usuario no encontrado o no actualizado' },
        HttpStatus.NOT_FOUND,
      );
    }
    const updated = res.rows[0];

    if (Array.isArray(consejoIds) && updated.rol !== 'administrador') {
      await this.sincronizarConsejosUsuario(id, consejoIds, caller);
    }

    if (Array.isArray(preguntasSeguridad)) {
      await this.db.query('DELETE FROM preguntas_seguridad WHERE usuario_id = $1', [id]);
      updated.preguntasSeguridad = await this.crearPreguntasParaUsuario(id, preguntasSeguridad);
    }

    await this.permisos.invalidar(id);
    if (rol !== undefined) {
      await this.revocarSesionesUsuario(id, 'PERMISSIONS_UPDATED');
    } else if (activo === false || Boolean(password)) {
      await this.revocarSesionesUsuario(id);
    }

    const soloCambioEstado =
      activo !== undefined &&
      !nombre &&
      !nombres &&
      !apellidos &&
      !email &&
      telefono === undefined &&
      !rol &&
      !password &&
      !Array.isArray(consejoIds) &&
      !Array.isArray(preguntasSeguridad) &&
      cedula === undefined &&
      tipoDocumento === undefined;

    await this.audit.registrar({
      accion: soloCambioEstado ? (activo ? 'REACTIVAR' : 'DESACTIVAR') : 'MODIFICAR',
      entidad: 'USUARIO',
      entidadId: id,
      detalle: { nombre, email, rol, activo, password: password ? 'actualizada' : undefined },
      req,
    });

    return { success: true, data: updated };
  }

  async deleteUser(rawId: any, req: any) {
    const id = this.parseId(rawId);
    if (req?.user?.id === id) {
      throw badRequest('No puedes eliminar tu propia cuenta');
    }
    const actual = await this.usuarioO404(id);
    const caller = req?.user;
    const esAdminCaller = !caller || String(caller.rol || '').toLowerCase() === 'administrador';
    if (!esAdminCaller && String(actual.rol || '').toLowerCase() === 'administrador') {
      throw new HttpException(
        { success: false, message: 'No tienes permiso para eliminar a un administrador' },
        HttpStatus.FORBIDDEN,
      );
    }

    await this.permisos.invalidar(id);
    await this.revocarSesionesUsuario(id);
    await this.db.query('DELETE FROM usuarios WHERE id = $1', [id]);

    await this.audit.registrar({
      accion: 'ELIMINAR',
      entidad: 'USUARIO',
      entidadId: id,
      detalle: { nombre: actual.nombre, email: actual.email, rol: actual.rol },
      req,
    });
    return { success: true, message: 'Usuario eliminado correctamente' };
  }

  async deactivateUser(rawId: any, req: any) {
    return this.deleteUser(rawId, req);
  }
}
