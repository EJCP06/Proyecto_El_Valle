import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { DatabaseService } from '../../common/database/database.service';
import { RedisService } from '../../common/cache/redis.service';
import { SESSION_KEY } from '../../common/auth/auth.constants';
import { AuditService } from '../../common/audit/audit.service';
import { MailService } from '../../common/mail/mail.service';
import { TelegramService } from '../../common/telegram/telegram.service';
import { validarPassword } from '../../common/validators/password';

const MAX_INTENTOS_OTP = 5;

function httpError(message: string, status = 400): HttpException {
  return new HttpException({ success: false, message }, status);
}

@Injectable()
export class RecuperacionService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly telegram: TelegramService,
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

  private async findUsuarioByEmail(email: string) {
    const res = await this.db.query(
      'SELECT id, email, activo, telegram_chat_id FROM usuarios WHERE LOWER(email) = LOWER($1)',
      [String(email).trim()],
    );
    return res.rows[0] || null;
  }

  private async findCodigoValido(email: string) {
    const res = await this.db.query(
      `SELECT rc.id, rc.usuario_id, rc.codigo, rc.expiracion, rc.intentos
         FROM recuperacion_clave rc
         JOIN usuarios u ON rc.usuario_id = u.id
        WHERE LOWER(u.email) = LOWER($1) AND rc.usado = false
        ORDER BY rc.fecha_creacion DESC LIMIT 1`,
      [String(email).trim()],
    );
    return res.rows[0] || null;
  }

  async solicitar(email: string, canal = 'email', req?: any) {
    if (!email) throw httpError('Correo requerido', 400);

    const usuario = await this.findUsuarioByEmail(email);
    if (!usuario) {
      return {
        success: true,
        message: 'Si el correo está registrado, recibirás un código de verificación',
        expiracion: 180,
      };
    }

    if (canal === 'telegram' && !usuario.telegram_chat_id) {
      throw httpError(
        'El usuario no tiene Telegram vinculado. Ve a Usuarios → Vincular Telegram.',
        400,
      );
    }

    const codigo = crypto.randomInt(100000, 1000000).toString();
    const codigoHash = await bcrypt.hash(codigo, 10);

    await this.db.query(
      'UPDATE recuperacion_clave SET usado = true WHERE usuario_id = $1 AND usado = false',
      [usuario.id],
    );
    await this.db.query(
      `INSERT INTO recuperacion_clave (usuario_id, codigo, expiracion, canal)
       VALUES ($1, $2, NOW() + INTERVAL '3 minutes', $3)`,
      [usuario.id, codigoHash, canal],
    );

    let enviado = false;
    if (canal === 'telegram') {
      const resultado = await this.telegram.enviarMensaje(
        usuario.telegram_chat_id,
        `🔐 <b>Código de recuperación</b>\n\nTu código es: <b>${codigo}</b>\n\nExpira en 3 minutos. No lo compartas.`,
      );
      enviado = Boolean(resultado?.ok);
    } else {
      try {
        await this.mail.enviarCorreoOTP(usuario.email, codigo);
        enviado = true;
      } catch {
        enviado = false;
      }
    }

    if (!enviado) {
      throw httpError(`Error al enviar el código por ${canal}.`, 500);
    }

    await this.audit.registrar({
      accion: 'SOLICITAR CÓDIGO DE RECUPERACIÓN',
      entidad: 'USUARIO',
      entidadId: usuario.id,
      detalle: { canal },
      req,
    });

    return { success: true, message: `Código enviado por ${canal}`, expiracion: 180 };
  }

  async verificar(email: string, codigo: string, req?: any) {
    if (!email || !codigo) throw httpError('Correo y código son requeridos', 400);

    const registro = await this.findCodigoValido(email);
    if (!registro) throw httpError('No hay código pendiente. Solicita uno nuevo.', 400);

    if (new Date() > new Date(registro.expiracion)) {
      await this.db.query('UPDATE recuperacion_clave SET usado = true WHERE id = $1', [registro.id]);
      throw httpError('El código ha expirado. Solicita uno nuevo.', 400);
    }

    if ((registro.intentos ?? 0) >= MAX_INTENTOS_OTP) {
      await this.db.query('UPDATE recuperacion_clave SET usado = true WHERE id = $1', [registro.id]);
      throw httpError('Demasiados intentos fallidos. Solicita un nuevo código.', 400);
    }

    const codigoValido = await bcrypt.compare(String(codigo), registro.codigo);
    if (!codigoValido) {
      const nuevosIntentos = (registro.intentos ?? 0) + 1;
      await this.db.query(
        'UPDATE recuperacion_clave SET intentos = $1, usado = $2 WHERE id = $3',
        [nuevosIntentos, nuevosIntentos >= MAX_INTENTOS_OTP, registro.id],
      );
      await this.audit.registrar({
        accion: 'CÓDIGO INCORRECTO',
        entidad: 'USUARIO',
        entidadId: registro.usuario_id,
        detalle: { email },
        req,
      });
      throw httpError(
        nuevosIntentos >= MAX_INTENTOS_OTP
          ? 'Demasiados intentos fallidos. Solicita un nuevo código.'
          : 'Código incorrecto',
        400,
      );
    }

    await this.audit.registrar({
      accion: 'CÓDIGO VERIFICADO',
      entidad: 'USUARIO',
      entidadId: registro.usuario_id,
      req,
    });

    return { success: true, message: 'Código verificado correctamente' };
  }

  async restablecer(email: string, codigo: string, newPassword: string, req?: any) {
    if (!email || !codigo || !newPassword) throw httpError('Todos los campos son requeridos', 400);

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

    const registro = await this.findCodigoValido(email);
    if (!registro) throw httpError('No hay código pendiente. Solicita uno nuevo.', 400);

    if (new Date() > new Date(registro.expiracion)) {
      await this.db.query('UPDATE recuperacion_clave SET usado = true WHERE id = $1', [registro.id]);
      throw httpError('El código ha expirado. Solicita uno nuevo.', 400);
    }

    if ((registro.intentos ?? 0) >= MAX_INTENTOS_OTP) {
      await this.db.query('UPDATE recuperacion_clave SET usado = true WHERE id = $1', [registro.id]);
      throw httpError('Demasiados intentos fallidos. Solicita un nuevo código.', 400);
    }

    const codigoValido = await bcrypt.compare(String(codigo), registro.codigo);
    if (!codigoValido) {
      const nuevosIntentos = (registro.intentos ?? 0) + 1;
      await this.db.query(
        'UPDATE recuperacion_clave SET intentos = $1, usado = $2 WHERE id = $3',
        [nuevosIntentos, nuevosIntentos >= MAX_INTENTOS_OTP, registro.id],
      );
      throw httpError(
        nuevosIntentos >= MAX_INTENTOS_OTP
          ? 'Demasiados intentos fallidos. Solicita un nuevo código.'
          : 'Código incorrecto',
        400,
      );
    }

    const usuario = await this.findUsuarioByEmail(email);
    if (!usuario) throw httpError('Usuario no encontrado', 404);

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.db.query(
      'UPDATE usuarios SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [passwordHash, usuario.id],
    );
    await this.db.query('UPDATE recuperacion_clave SET usado = true WHERE id = $1', [registro.id]);
    await this.revocarSesionesUsuario(usuario.id);

    await this.audit.registrar({
      accion: 'RESTABLECER CONTRASEÑA',
      entidad: 'USUARIO',
      entidadId: usuario.id,
      req,
    });

    return { success: true, message: 'Contraseña actualizada exitosamente' };
  }

  async vincularTelegram(email: string, codigo: string, req?: any) {
    if (!email || !codigo) throw httpError('Correo y código son requeridos', 400);

    const emailLower = String(email).toLowerCase().trim();
    const user = req?.user;
    if (!user) throw httpError('Autenticación requerida', 401);
    const rolUser = String(user.rol || '').toLowerCase();
    if (rolUser !== 'administrador' && rolUser !== 'coordinador' && String(user.email || '').toLowerCase().trim() !== emailLower) {
      throw httpError('Solo puedes vincular Telegram a tu propia cuenta', 403);
    }
    const result = await this.db.query(
      'SELECT id, codigo, chat_id, expira_en FROM telegram_pending_links WHERE LOWER(email) = $1 ORDER BY creado_en DESC LIMIT 1',
      [emailLower],
    );
    if (result.rows.length === 0) {
      throw httpError(
        'No hay vinculación pendiente para este correo. Envía /start tu@email.com al bot primero.',
        400,
      );
    }

    const pendiente = result.rows[0];
    if (new Date(pendiente.expira_en) < new Date()) {
      await this.db.query('DELETE FROM telegram_pending_links WHERE id = $1', [pendiente.id]);
      throw httpError('El código ha expirado. Vuelve a enviar /start al bot.', 400);
    }

    if (pendiente.codigo !== String(codigo).trim()) {
      throw httpError('Código incorrecto', 400);
    }

    const actualizado = await this.db.query(
      'UPDATE usuarios SET telegram_chat_id = $1 WHERE LOWER(email) = LOWER($2) RETURNING id',
      [pendiente.chat_id, email],
    );
    await this.db.query('DELETE FROM telegram_pending_links WHERE id = $1', [pendiente.id]);

    await this.audit.registrar({
      accion: 'VINCULAR TELEGRAM',
      entidad: 'USUARIO',
      entidadId: actualizado.rows[0] ? actualizado.rows[0].id : null,
      req,
    });

    return { success: true, message: 'Telegram vinculado correctamente' };
  }

  async desvincularTelegram(userId: number, req: any) {
    await this.db.query('UPDATE usuarios SET telegram_chat_id = NULL WHERE id = $1', [userId]);
    await this.audit.registrar({
      accion: 'DESVINCULAR TELEGRAM',
      entidad: 'USUARIO',
      entidadId: userId,
      req,
    });
    return { success: true, message: 'Telegram desvinculado correctamente' };
  }
}
