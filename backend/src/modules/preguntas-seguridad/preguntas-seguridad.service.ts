import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { DatabaseService } from '../../common/database/database.service';
import { RedisService } from '../../common/cache/redis.service';
import { SESSION_KEY } from '../../common/auth/auth.constants';
import { AuditService } from '../../common/audit/audit.service';
import { validarPassword } from '../../common/validators/password';

function httpError(message: string, status = 400, extra?: Record<string, any>): HttpException {
  return new HttpException({ success: false, message, ...extra }, status);
}

function esHashBcrypt(valor: any): boolean {
  return typeof valor === 'string' && /^\$2[aby]\$\d{2}\$/.test(valor) && valor.length === 60;
}

async function compararRespuesta(input: any, stored: any): Promise<boolean> {
  const normalized = (input || '').toLowerCase().trim();
  if (!stored) return false;
  if (esHashBcrypt(stored)) {
    return bcrypt.compare(normalized, stored);
  }
  return normalized === String(stored).toLowerCase().trim();
}

@Injectable()
export class PreguntasSeguridadService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  private async findByUsuarioId(usuarioId: number) {
    const res = await this.db.query(
      'SELECT id, usuario_id, pregunta_id, pregunta, created_at FROM preguntas_seguridad WHERE usuario_id = $1',
      [usuarioId],
    );
    return res.rows;
  }

  private async findByUsuarioIdConRespuestas(usuarioId: number) {
    const res = await this.db.query(
      'SELECT id, usuario_id, pregunta_id, pregunta, respuesta FROM preguntas_seguridad WHERE usuario_id = $1',
      [usuarioId],
    );
    return res.rows;
  }

  private async findUsuarioByEmail(email: string) {
    const res = await this.db.query('SELECT * FROM usuarios WHERE LOWER(email) = LOWER($1)', [email]);
    return res.rows[0] || null;
  }

  private async crearPreguntas(usuarioId: number, preguntas: any[]) {
    if (!Array.isArray(preguntas)) return [];
    const creadas: any[] = [];
    for (const item of preguntas) {
      const preguntaId = parseInt(item?.preguntaId, 10);
      const respuesta = String(item?.respuesta || '').trim();
      if (!preguntaId || !respuesta) continue;

      const cat = await this.db.query('SELECT id, nombre FROM cat_preguntas_seguridad WHERE id = $1', [
        preguntaId,
      ]);
      if (cat.rows.length === 0) continue;

      const respuestaHash = await bcrypt.hash(respuesta.toLowerCase(), 10);
      const res = await this.db.query(
        `INSERT INTO preguntas_seguridad (usuario_id, pregunta_id, pregunta, respuesta)
         VALUES ($1, $2, $3, $4)
         RETURNING id, usuario_id, pregunta_id, pregunta, created_at`,
        [usuarioId, preguntaId, cat.rows[0].nombre, respuestaHash],
      );
      creadas.push(res.rows[0]);
    }
    return creadas;
  }

  async getMias(usuarioId: number) {
    return { success: true, data: await this.findByUsuarioId(usuarioId) };
  }

  async getAllByUser(usuarioIdRaw: any, req: any) {
    const usuarioId = parseInt(usuarioIdRaw, 10);
    if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
      throw httpError('ID de usuario inválido', 400);
    }
    const rolUser = String(req.user.rol || '').toLowerCase();
    if (usuarioId !== req.user.id && rolUser !== 'administrador' && rolUser !== 'coordinador') {
      throw httpError('No tienes permiso para consultar las preguntas de este usuario', 403, {
        code: 'PERMISSION_DENIED',
      });
    }
    return { success: true, data: await this.findByUsuarioId(usuarioId) };
  }

  async replaceMine(usuarioId: number, body: any, req: any) {
    const { preguntas } = body ?? {};
    if (preguntas !== undefined && !Array.isArray(preguntas)) {
      throw httpError('preguntas debe ser un arreglo', 400);
    }
    const items = preguntas || [];

    const actuales = await this.findByUsuarioIdConRespuestas(usuarioId);
    const actualesIds = new Set(actuales.map((a: any) => a.id));
    const payloadIds = new Set(items.filter((p: any) => p.id).map((p: any) => p.id));

    for (const row of actuales) {
      if (!payloadIds.has(row.id)) {
        await this.db.query('DELETE FROM preguntas_seguridad WHERE id = $1', [row.id]);
      }
    }

    for (const item of items) {
      if (!item?.id || !actualesIds.has(item.id)) continue;
      const respuesta = String(item.respuesta || '').trim();
      if (!respuesta) continue;
      const preguntaId = parseInt(item.preguntaId, 10);
      const cat = await this.db.query('SELECT id, nombre FROM cat_preguntas_seguridad WHERE id = $1', [
        preguntaId,
      ]);
      if (cat.rows.length === 0) continue;
      const respuestaHash = await bcrypt.hash(respuesta.toLowerCase(), 10);
      await this.db.query(
        `UPDATE preguntas_seguridad
            SET pregunta_id = $2, pregunta = $3, respuesta = $4
          WHERE id = $1`,
        [item.id, preguntaId, cat.rows[0].nombre, respuestaHash],
      );
    }

    await this.crearPreguntas(usuarioId, items.filter((p: any) => !p?.id));

    await this.audit.registrar({
      accion: 'MODIFICAR PREGUNTAS DE SEGURIDAD',
      entidad: 'USUARIO',
      entidadId: usuarioId,
      req,
    });

    return { success: true, message: 'Preguntas de seguridad actualizadas' };
  }

  private async validarRespuestas(preguntas: any[], respuestas: any[]): Promise<boolean> {
    for (const r of respuestas) {
      if (!r?.preguntaId || typeof r.respuesta !== 'string' || !r.respuesta.trim()) return false;
      const preg = preguntas.find((p) => p.id === r.preguntaId);
      if (!preg) return false;
      const match = await compararRespuesta(r.respuesta, preg.respuesta);
      if (!match) return false;
    }
    return true;
  }

  private validarCompletoYUnico(preguntas: any[], respuestas: any[]) {
    if (respuestas.length !== preguntas.length) {
      throw httpError('Debes responder todas las preguntas de seguridad', 401);
    }
    const ids = respuestas.map((r) => r.preguntaId);
    if (new Set(ids).size !== ids.length) {
      throw httpError('No puedes responder la misma pregunta más de una vez', 401);
    }
  }

  async verifyAnswers(email: string, respuestas: any, req: any) {
    if (!email) throw httpError('Email requerido', 400);

    const usuario = await this.findUsuarioByEmail(email);
    if (!usuario) throw httpError('Usuario no encontrado', 404);

    const preguntas = await this.findByUsuarioIdConRespuestas(usuario.id);
    if (preguntas.length === 0) throw httpError('No hay preguntas de seguridad registradas', 400);

    if (!respuestas || !Array.isArray(respuestas) || respuestas.length === 0) {
      return {
        success: false,
        message: 'Preguntas encontradas',
        data: { preguntas: preguntas.map((p: any) => ({ id: p.id, pregunta: p.pregunta })) },
      };
    }

    this.validarCompletoYUnico(preguntas, respuestas);

    const allCorrect = await this.validarRespuestas(preguntas, respuestas);
    if (!allCorrect) {
      await this.audit.registrar({
        accion: 'RESPUESTAS DE SEGURIDAD INCORRECTAS',
        entidad: 'USUARIO',
        entidadId: usuario.id,
        req,
      });
      throw httpError('Las respuestas no son correctas', 401);
    }

    await this.audit.registrar({
      accion: 'VERIFICAR PREGUNTAS DE SEGURIDAD',
      entidad: 'USUARIO',
      entidadId: usuario.id,
      req,
    });

    return {
      success: true,
      message: 'Respuestas correctas. Puede restablecer su contraseña.',
      data: { usuarioId: usuario.id },
    };
  }

  async resetBySecurityQuestions(
    email: string,
    respuestas: any,
    passwordRaw: any,
    req: any,
  ) {
    const errores = validarPassword(passwordRaw);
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

    if (!email || !respuestas || !Array.isArray(respuestas) || !passwordRaw) {
      throw httpError('Todos los campos son requeridos', 400);
    }

    const usuario = await this.findUsuarioByEmail(email);
    if (!usuario) throw httpError('Usuario no encontrado', 404);

    const preguntas = await this.findByUsuarioIdConRespuestas(usuario.id);
    if (preguntas.length === 0) throw httpError('No hay preguntas de seguridad registradas', 400);

    this.validarCompletoYUnico(preguntas, respuestas);

    const allCorrect = await this.validarRespuestas(preguntas, respuestas);
    if (!allCorrect) throw httpError('Las respuestas no son correctas', 401);

    const passwordHash = await bcrypt.hash(passwordRaw, 10);
    await this.db.query('UPDATE usuarios SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [
      passwordHash,
      usuario.id,
    ]);

    const rev = await this.db.query(
      'UPDATE sesiones_usuario SET revocada = true WHERE usuario_id = $1 AND revocada = false RETURNING jti',
      [usuario.id],
      { invalidarCache: false },
    );
    for (const row of rev.rows) {
      if (row.jti) await this.redis.del(SESSION_KEY(row.jti));
    }

    await this.audit.registrar({
      accion: 'RESTABLECER CONTRASEÑA',
      entidad: 'USUARIO',
      entidadId: usuario.id,
      req,
    });

    return { success: true, message: 'Contraseña restablecida correctamente' };
  }
}
