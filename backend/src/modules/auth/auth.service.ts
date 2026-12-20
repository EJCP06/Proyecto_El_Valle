import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { DatabaseService } from '../../common/database/database.service';
import { RedisService } from '../../common/cache/redis.service';
import { AuditService } from '../../common/audit/audit.service';
import { PermissionService } from '../../common/auth/permission.service';
import { SESSION_KEY } from '../../common/auth/auth.constants';
import { validarPassword } from '../../common/validators/password';
import { ChangePasswordDto, UpdateProfileDto } from './dto/auth-usuario.dto';

function parseDevice(userAgent?: string): string {
  if (!userAgent) return 'Desconocido';
  if (userAgent.includes('Mobile')) return 'Móvil';
  if (userAgent.includes('Windows')) return 'Windows';
  if (userAgent.includes('Mac')) return 'Mac';
  if (userAgent.includes('Linux')) return 'Linux';
  return 'Escritorio';
}

const esLocal = (ip?: string) => !ip || ip === '::1' || ip === '127.0.0.1';

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jwt: JwtService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly permisos: PermissionService,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private async incrementarIntentosIP(ip?: string): Promise<void> {
    if (esLocal(ip)) return;
    try {
      const cfg = await this.db.query(
        `SELECT clave, valor FROM configuracion WHERE clave IN ('IP_VALIDACION','MAX_INTENTOS_LOGIN','TIEMPO_BLOQUEO_MIN','NOTIFICAR_BLOQUEO_RECURRENTE')`,
      );
      const validacionActiva = (cfg.rows.find((r) => r.clave === 'IP_VALIDACION')?.valor ?? 'true') === 'true';
      if (!validacionActiva) return;

      const rawMax = cfg.rows.find((r) => r.clave === 'MAX_INTENTOS_LOGIN')?.valor;
      const rawMins = cfg.rows.find((r) => r.clave === 'TIEMPO_BLOQUEO_MIN')?.valor;
      const max = parseInt(rawMax ?? '', 10);
      const mins = parseInt(rawMins ?? '', 10);
      if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(mins) || mins <= 0) return;
      const hasta = new Date(Date.now() + mins * 60 * 1000);
      const res = await this.db.query(
        `INSERT INTO ip_intentos (ip, intentos_fallidos, bloqueada_hasta, actualizado_en)
         VALUES ($1, 1, NULL, NOW())
         ON CONFLICT (ip) DO UPDATE SET
           intentos_fallidos = ip_intentos.intentos_fallidos + 1,
           bloqueada_hasta = CASE
             WHEN ip_intentos.intentos_fallidos + 1 >= $2 THEN $3::timestamp
             ELSE ip_intentos.bloqueada_hasta
           END,
           actualizado_en = NOW()
         RETURNING intentos_fallidos, bloqueada_hasta`,
        [ip, max, hasta],
      );
      const fila = res.rows[0];
      if (fila && fila.intentos_fallidos >= max && fila.bloqueada_hasta) {
        await this.audit.registrar({
          accion: 'BLOQUEO IP',
          entidad: 'SEGURIDAD',
          detalle: { ip, intentos: fila.intentos_fallidos, minutos: mins },
          ip,
        });
      }
    } catch {
      /* silencioso */
    }
  }

  private async limpiarIntentosIP(ip?: string): Promise<void> {
    if (esLocal(ip)) return;
    try {
      await this.db.query(`DELETE FROM ip_intentos WHERE ip = $1`, [ip]);
    } catch {
      /* silencioso */
    }
  }

  private noAutorizado(message: string): HttpException {
    return new HttpException({ success: false, message }, HttpStatus.UNAUTHORIZED);
  }

  private async verificarBloqueoIP(ip?: string): Promise<void> {
    if (esLocal(ip)) return;
    try {
      const cfg = await this.db.query(
        `SELECT valor FROM configuracion WHERE clave = 'IP_VALIDACION'`,
      );
      if (cfg.rows[0] && cfg.rows[0].valor !== 'true') return;

      const res = await this.db.query(
        `SELECT bloqueada_hasta FROM ip_intentos WHERE ip = $1 AND bloqueada_hasta > NOW()`,
        [ip],
        { cache: false },
      );
      if (res.rows.length > 0) {
        const minutos = Math.max(
          1,
          Math.ceil((new Date(res.rows[0].bloqueada_hasta).getTime() - Date.now()) / 60000),
        );
        throw new HttpException(
          {
            success: false,
            code: 'IP_BLOCKED_TEMP',
            message: `Demasiados intentos fallidos. Tu IP está bloqueada temporalmente (${minutos} min restantes).`,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    } catch (err) {
      if (err instanceof HttpException) throw err;
    }
  }

  async getEstadoSistema() {
    try {
      const res = await this.db.query(
        `SELECT valor FROM configuracion WHERE clave = 'MODO_MANTENIMIENTO'`,
        [],
        { cache: false },
      );
      const activo = (res.rows[0]?.valor ?? 'false') === 'true';
      return { success: true, data: { modoMantenimiento: activo } };
    } catch {
      return { success: true, data: { modoMantenimiento: false } };
    }
  }

  async login(email: string, password: string, req: any) {
    if (!email || !password) {
      throw new HttpException(
        { success: false, message: 'Email y contraseña requeridos' },
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.verificarBloqueoIP(req.ip);

    const resUser = await this.db.query('SELECT * FROM usuarios WHERE LOWER(email) = LOWER($1)', [email]);
    const usuario = resUser.rows[0];

    if (!usuario || !usuario.activo) {
      await this.incrementarIntentosIP(req.ip);
      await this.audit.registrar({
        accion: 'INICIAR SESIÓN FALLIDO',
        entidad: 'AUTENTICACIÓN',
        detalle: { email },
        req,
      });
      throw this.noAutorizado('Credenciales inválidas o usuario inactivo');
    }

    const coincide = await bcrypt.compare(password, usuario.password);
    if (!coincide) {
      await this.incrementarIntentosIP(req.ip);
      await this.audit.registrar({
        accion: 'INICIAR SESIÓN FALLIDO',
        entidad: 'AUTENTICACIÓN',
        detalle: { email },
        req,
      });
      throw this.noAutorizado('Credenciales inválidas');
    }

    const estado = await this.getEstadoSistema();
    if (estado.data.modoMantenimiento && String(usuario.rol || '').toLowerCase() !== 'administrador') {
      throw new HttpException(
        {
          success: false,
          code: 'MAINTENANCE_MODE',
          message: 'Lo sentimos, el sistema se encuentra en mantenimiento.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const jti = crypto.randomUUID();
    const token = this.jwt.sign({ sub: usuario.id, email: usuario.email, rol: usuario.rol, jti });
    const expiraEn = new Date(Date.now() + 8 * 60 * 60 * 1000);

    await this.db.query(
      `INSERT INTO sesiones_usuario (usuario_id, jti, token_hash, ip, user_agent, dispositivo, expira_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [usuario.id, jti, this.hashToken(token), req.ip, req.headers?.['user-agent'], parseDevice(req.headers?.['user-agent']), expiraEn],
    );

    // Sesión única: se revocan todas las sesiones anteriores del usuario.
    const revocadas = await this.db.query(
      `UPDATE sesiones_usuario SET revocada = true WHERE usuario_id = $1 AND jti != $2 RETURNING jti`,
      [usuario.id, jti],
    );
    for (const r of revocadas.rows) await this.redis.del(SESSION_KEY(r.jti));

    await this.limpiarIntentosIP(req.ip);

    await this.audit.registrar({
      accion: 'INICIAR SESIÓN',
      entidad: 'AUTENTICACIÓN',
      entidadId: usuario.id,
      usuarioId: usuario.id,
      detalle: { dispositivo: parseDevice(req.headers?.['user-agent']) },
      req,
    });

    return {
      success: true,
      data: {
        token,
        user: {
          id: usuario.id,
          nombre: usuario.nombre,
          nombres: usuario.nombres,
          apellidos: usuario.apellidos,
          tipoDocumento: usuario.tipo_documento,
          cedula: usuario.cedula,
          email: usuario.email,
          telefono: usuario.telefono,
          rol: usuario.rol,
          activo: usuario.activo,
        },
      },
    };
  }

  async logout(req: any) {
    if (req.user?.jti) {
      await this.db.query(`UPDATE sesiones_usuario SET revocada = true WHERE jti = $1`, [req.user.jti]);
      await this.redis.del(SESSION_KEY(req.user.jti));
      await this.audit.registrar({
        accion: 'CERRAR SESIÓN',
        entidad: 'AUTENTICACIÓN',
        entidadId: req.user.id,
        usuarioId: req.user.id,
        req,
      });
    }
    return { success: true, message: 'Sesión cerrada correctamente' };
  }

  async profile(userId: number) {
    const res = await this.db.query(
      `SELECT id, nombre, nombres, apellidos,
              tipo_documento as "tipoDocumento", cedula,
              email, telefono, rol, activo,
              telegram_chat_id as "telegramChatId",
              created_at
         FROM usuarios WHERE id = $1`,
      [userId],
    );
    if (res.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Usuario no encontrado' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, data: res.rows[0] };
  }

  async getMyAccess(userId: number) {
    const [permisosRes, consejosRes] = await Promise.all([
      this.db.query(
        `SELECT p.id, p.modulo, p.accion, rp.created_at as "createdAt"
           FROM usuarios u
           INNER JOIN roles_permisos rp ON rp.rol = u.rol AND rp.activo = TRUE
           INNER JOIN permisos p ON p.id = rp.permiso_id AND p.activo = TRUE
          WHERE u.id = $1
          ORDER BY p.modulo, p.accion`,
        [userId],
      ),
      this.db.query(
        `SELECT c.id, c.nombre, c.rif, uc.activo, uc.created_at as "createdAt"
           FROM usuarios_consejos uc
           INNER JOIN consejos_comunales c ON c.id = uc.consejo_id
          WHERE uc.usuario_id = $1 AND uc.activo = TRUE AND c.activo = TRUE
          ORDER BY c.id`,
        [userId],
      ),
    ]);
    return { success: true, data: { permisos: permisosRes.rows, consejos: consejosRes.rows } };
  }

  async updateProfile(userId: number, dto: UpdateProfileDto, req: any) {
    const { nombre, nombres, apellidos, tipoDocumento, cedula, email, telefono, password } = dto;
    if (
      !nombre &&
      !nombres &&
      !apellidos &&
      !email &&
      telefono === undefined &&
      cedula === undefined &&
      tipoDocumento === undefined &&
      !password
    ) {
      throw new HttpException(
        { success: false, message: 'Nombre o correo requeridos' },
        HttpStatus.BAD_REQUEST,
      );
    }

    const actualRes = await this.db.query(
      `SELECT id, nombre, nombres, apellidos,
              tipo_documento as "tipoDocumento", cedula,
              email, telefono, rol, activo, created_at
         FROM usuarios WHERE id = $1`,
      [userId],
    );
    const usuario = actualRes.rows[0];
    if (!usuario) {
      throw new HttpException({ success: false, message: 'Usuario no encontrado' }, HttpStatus.NOT_FOUND);
    }

    const nuevosNombres = nombres !== undefined ? String(nombres).trim() : (usuario.nombres ?? '');
    const nuevosApellidos = apellidos !== undefined ? String(apellidos).trim() : (usuario.apellidos ?? '');
    const nuevoNombre =
      nombres !== undefined || apellidos !== undefined
        ? [nuevosNombres, nuevosApellidos].filter(Boolean).join(' ').trim()
        : String(nombre ?? usuario.nombre).trim();
    const nuevoEmail = String(email ?? usuario.email).trim().toLowerCase();
    const nuevoTelefono = telefono !== undefined ? (String(telefono).trim() || null) : usuario.telefono;
    const nuevaCedula = cedula !== undefined ? (String(cedula).trim() || null) : usuario.cedula;
    const nuevoTipoDoc =
      tipoDocumento !== undefined
        ? (tipoDocumento ? String(tipoDocumento).toUpperCase() : null)
        : usuario.tipoDocumento;

    if (nuevoNombre.length === 0) {
      throw new HttpException({ success: false, message: 'Nombres y apellidos no pueden estar vacíos' }, HttpStatus.BAD_REQUEST);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuevoEmail)) {
      throw new HttpException({ success: false, message: 'El correo electrónico no es válido' }, HttpStatus.BAD_REQUEST);
    }

    if (nuevoEmail !== String(usuario.email).toLowerCase()) {
      const existente = await this.db.query('SELECT id FROM usuarios WHERE LOWER(email) = LOWER($1)', [nuevoEmail]);
      if (existente.rows.length > 0 && existente.rows[0].id !== usuario.id) {
        throw new HttpException(
          { success: false, message: 'El correo electrónico ya está registrado' },
          HttpStatus.BAD_REQUEST,
        );
      }
    }

    if (password && String(password).trim().length > 0) {
      const erroresPass = validarPassword(password);
      if (erroresPass.length > 0) {
        throw new HttpException(
          {
            success: false,
            message: `La contraseña no cumple los requisitos de seguridad: ${erroresPass.join(', ')}`,
            errors: erroresPass,
          },
          HttpStatus.BAD_REQUEST,
        );
      }
      const hash = await bcrypt.hash(password, 10);
      await this.db.query(
        'UPDATE usuarios SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [hash, usuario.id],
      );
    }

    let updatedRes;
    try {
      updatedRes = await this.db.query(
        `UPDATE usuarios
            SET nombre = $1,
                nombres = $2,
                apellidos = $3,
                tipo_documento = $4,
                cedula = $5,
                email = $6,
                telefono = $7,
                updated_at = CURRENT_TIMESTAMP
          WHERE id = $8
          RETURNING id, nombre, nombres, apellidos, tipo_documento as "tipoDocumento", cedula, email, telefono, rol, activo, created_at`,
        [
          nuevoNombre,
          nuevosNombres || nuevoNombre,
          nuevosApellidos,
          nuevaCedula ? (nuevoTipoDoc || 'V') : nuevoTipoDoc,
          nuevaCedula,
          nuevoEmail,
          nuevoTelefono,
          usuario.id,
        ],
      );
    } catch (err: any) {
      if (err?.code === '23505') {
        throw new HttpException(
          { success: false, message: 'Ya existe un usuario con ese correo o documento de identidad' },
          HttpStatus.BAD_REQUEST,
        );
      }
      throw err;
    }

    await this.audit.registrar({
      accion: 'MODIFICAR PERFIL',
      entidad: 'USUARIO',
      entidadId: usuario.id,
      usuarioId: usuario.id,
      detalle: { nombre: nuevoNombre, nombres: nuevosNombres, apellidos: nuevosApellidos, tipoDocumento: nuevoTipoDoc, cedula: nuevaCedula, email: nuevoEmail },
      req,
    });

    return { success: true, data: updatedRes.rows[0] };
  }

  async changePassword(userId: number, dto: ChangePasswordDto, req: any) {
    const { currentPassword, newPassword } = dto;
    if (!currentPassword || !newPassword) {
      throw new HttpException(
        { success: false, message: 'Contraseña actual y nueva contraseña requeridas' },
        HttpStatus.BAD_REQUEST,
      );
    }

    const errores = validarPassword(newPassword);
    if (errores.length > 0) {
      throw new HttpException(
        {
          success: false,
          message: `La contraseña no cumple los requisitos de seguridad: ${errores.join(', ')}`,
          errors: errores,
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    const res = await this.db.query('SELECT id, password FROM usuarios WHERE id = $1', [userId]);
    const usuario = res.rows[0];
    if (!usuario) {
      throw new HttpException({ success: false, message: 'Usuario no encontrado' }, HttpStatus.NOT_FOUND);
    }
    if (!usuario.password || !(await bcrypt.compare(currentPassword, usuario.password))) {
      throw this.noAutorizado('La contraseña actual es incorrecta');
    }

    const hash = await bcrypt.hash(newPassword, 10);
    await this.db.query('UPDATE usuarios SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [
      hash,
      usuario.id,
    ]);

    // Revocar otras sesiones activas (mantener la sesión actual si existe jti)
    const jtiActual = req?.user?.jti ?? null;
    const rev = await this.db.query(
      `UPDATE sesiones_usuario
          SET revocada = true
        WHERE usuario_id = $1
          AND revocada = false
          AND ($2::text IS NULL OR jti <> $2)
        RETURNING jti`,
      [usuario.id, jtiActual],
      { invalidarCache: false },
    );
    for (const row of rev.rows) {
      if (row.jti) await this.redis.del(SESSION_KEY(row.jti));
    }

    await this.audit.registrar({
      accion: 'CAMBIAR CONTRASEÑA',
      entidad: 'USUARIO',
      entidadId: usuario.id,
      usuarioId: usuario.id,
      req,
    });

    return { success: true, message: 'Contraseña actualizada correctamente' };
  }
}
