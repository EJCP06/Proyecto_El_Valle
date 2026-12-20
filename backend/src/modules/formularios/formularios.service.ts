import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService } from '../../common/database/database.service';
import { esAdmin } from '../../common/auth/alcance.service';

interface Queryable {
  query(text: string, params?: any[]): Promise<{ rows: any[]; rowCount: number | null }>;
}

function badRequest(message: string, code?: string, extra?: Record<string, any>): HttpException {
  return new HttpException(
    { success: false, message, ...(code ? { code } : {}), ...(extra || {}) },
    HttpStatus.BAD_REQUEST,
  );
}

@Injectable()
export class FormulariosService {
  constructor(private readonly db: DatabaseService) {}

  // ── Helpers ──────────────────────────────────────────────────────────

  private async camposDe(cliente: Queryable, formularioId: number, soloActivas = true) {
    const res = await cliente.query(
      `SELECT id, label, tipo, requerido, opciones, orden
         FROM preguntas
        WHERE formulario_id = $1 ${soloActivas ? 'AND activo = TRUE' : ''}
        ORDER BY orden ASC, id ASC`,
      [formularioId],
    );
    return res.rows.map((row) => ({
      id: row.id,
      label: row.label,
      tipo: row.tipo,
      requerido: row.requerido,
      opciones: row.opciones || [],
      orden: row.orden,
    }));
  }

  private parseId(raw: any): number {
    const id = Number(raw);
    return Number.isInteger(id) && id > 0 ? id : NaN;
  }

  // ── Formularios ──────────────────────────────────────────────────────

  async getAll(page = 1, limit = 10) {
    const offset = (page - 1) * limit;
    const [dataRes, totalRes] = await Promise.all([
      this.db.query(
        `SELECT f.id, f.titulo, f.descripcion, f.activo, f.alcance, f.created_at,
                (SELECT COUNT(*)::int FROM preguntas p
                  WHERE p.formulario_id = f.id AND p.activo = TRUE) as num_campos
           FROM formularios f
          ORDER BY f.id DESC LIMIT $1 OFFSET $2`,
        [limit, offset],
      ),
      this.db.query('SELECT COUNT(*)::int as total FROM formularios'),
    ]);
    return { success: true, data: dataRes.rows, pagination: { page, limit, total: totalRes.rows[0].total } };
  }

  async findFormulario(id: number) {
    const res = await this.db.query(
      'SELECT id, titulo, descripcion, activo, alcance, created_at FROM formularios WHERE id = $1',
      [id],
    );
    if (res.rows.length === 0) return null;
    const form = res.rows[0];
    return {
      id: form.id,
      titulo: form.titulo,
      descripcion: form.descripcion,
      activo: form.activo,
      alcance: form.alcance,
      campos: await this.camposDe(this.db, form.id, true),
      created_at: form.created_at,
    };
  }

  async getById(rawId: any) {
    const id = this.parseId(rawId);
    const data = Number.isNaN(id) ? null : await this.findFormulario(id);
    if (!data) {
      throw new HttpException({ success: false, message: 'Formulario no encontrado' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, data };
  }

  private async insertarCampo(cliente: Queryable, formularioId: number, c: any, orden: number) {
    if (!c || !c.id || !c.label || !c.tipo) {
      throw badRequest('Cada campo requiere id, label y tipo');
    }
    const res = await cliente.query(
      `INSERT INTO preguntas (id, formulario_id, label, tipo, requerido, opciones, orden)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, label, tipo, requerido, opciones, orden`,
      [c.id, formularioId, c.label, c.tipo, c.requerido || false, c.opciones || null, orden],
    );
    return { ...res.rows[0], opciones: res.rows[0].opciones || [] };
  }

  async create(body: any) {
    const { titulo, descripcion, alcance, campos } = body || {};
    if (!titulo) throw badRequest('El título es obligatorio');

    const cliente = await this.db.connect();
    try {
      await cliente.query('BEGIN');
      const resForm = await cliente.query(
        'INSERT INTO formularios (titulo, descripcion, alcance) VALUES ($1, $2, $3) RETURNING *',
        [titulo, descripcion ?? null, alcance || 'familiar'],
      );
      const form = resForm.rows[0];
      const insertados: any[] = [];
      const lista = Array.isArray(campos) ? campos : [];
      for (let i = 0; i < lista.length; i++) {
        insertados.push(await this.insertarCampo(cliente, form.id, lista[i], i + 1));
      }
      await cliente.query('COMMIT');
      return {
        success: true,
        data: {
          id: form.id,
          titulo: form.titulo,
          descripcion: form.descripcion,
          activo: form.activo,
          alcance: form.alcance,
          campos: insertados,
          created_at: form.created_at,
        },
      };
    } catch (error: any) {
      await cliente.query('ROLLBACK');
      if (error?.code === '23505' && error?.constraint === 'preguntas_pkey') {
        throw badRequest('Ya existe una pregunta con ese identificador');
      }
      throw error;
    } finally {
      cliente.release();
    }
  }

  /**
   * Edita el formulario sin borrar preguntas: las que ya no vienen en
   * `campos` se desactivan (activo = false) para no perder respuestas
   * históricas. Las existentes se actualizan por id; las nuevas se crean.
   */
  async update(rawId: any, body: any) {
    const id = this.parseId(rawId);
    const { titulo, descripcion, activo, alcance, campos } = body || {};

    const cliente = await this.db.connect();
    try {
      await cliente.query('BEGIN');

      const resForm = await cliente.query(
        `UPDATE formularios
            SET titulo = COALESCE($1, titulo),
                descripcion = COALESCE($2, descripcion),
                activo = COALESCE($3, activo),
                alcance = COALESCE($4, alcance)
          WHERE id = $5
          RETURNING *`,
        [titulo ?? null, descripcion ?? null, activo !== undefined ? activo : null, alcance || null, Number.isNaN(id) ? -1 : id],
      );
      if (resForm.rows.length === 0) {
        await cliente.query('ROLLBACK');
        throw new HttpException({ success: false, message: 'Formulario no encontrado' }, HttpStatus.NOT_FOUND);
      }
      const form = resForm.rows[0];

      if (Array.isArray(campos)) {
        const existentesRes = await cliente.query(
          'SELECT id, formulario_id FROM preguntas WHERE formulario_id = $1',
          [id],
        );
        const idsDelFormulario = new Set(existentesRes.rows.map((r) => r.id));

        const idsEntrantes: string[] = campos.map((c: any) => c?.id).filter(Boolean);
        const duplicadosIds = idsEntrantes.filter((v, i) => idsEntrantes.indexOf(v) !== i);
        if (duplicadosIds.length > 0) {
          throw badRequest('Hay identificadores de pregunta repetidos en el formulario');
        }

        if (idsEntrantes.length > 0) {
          const ajenas = await cliente.query(
            'SELECT id FROM preguntas WHERE id = ANY($1::text[]) AND formulario_id <> $2',
            [idsEntrantes, id],
          );
          if (ajenas.rows.length > 0) {
            throw badRequest('Uno de los identificadores de pregunta ya pertenece a otro formulario');
          }
        }

        for (let i = 0; i < campos.length; i++) {
          const c = campos[i];
          if (!c || !c.id || !c.label || !c.tipo) {
            throw badRequest('Cada campo requiere id, label y tipo');
          }
          if (idsDelFormulario.has(c.id)) {
            await cliente.query(
              `UPDATE preguntas
                  SET label = $3, tipo = $4, requerido = $5, opciones = $6,
                      orden = $7, activo = TRUE
                WHERE id = $1 AND formulario_id = $2`,
              [c.id, id, c.label, c.tipo, c.requerido || false, c.opciones || null, i + 1],
            );
          } else {
            await this.insertarCampo(cliente, id, c, i + 1);
          }
        }

        // Las preguntas que ya no están en la lista se desactivan, no se borran.
        await cliente.query(
          `UPDATE preguntas
              SET activo = (id = ANY($2::text[]))
            WHERE formulario_id = $1`,
          [id, idsEntrantes],
        );
      }

      const camposFinales = await this.camposDe(cliente, id, true);
      await cliente.query('COMMIT');

      return {
        success: true,
        data: {
          id: form.id,
          titulo: form.titulo,
          descripcion: form.descripcion,
          activo: form.activo,
          alcance: form.alcance,
          campos: camposFinales,
          created_at: form.created_at,
        },
      };
    } catch (error) {
      try {
        await cliente.query('ROLLBACK');
      } catch {
        /* ya se hizo rollback */
      }
      throw error;
    } finally {
      cliente.release();
    }
  }

  async delete(rawId: any) {
    const id = this.parseId(rawId);
    const existe = Number.isNaN(id) ? null : await this.findFormulario(id);
    if (!existe) {
      throw new HttpException({ success: false, message: 'Formulario no encontrado' }, HttpStatus.NOT_FOUND);
    }
    await this.db.query('DELETE FROM formularios WHERE id = $1', [id]);
    return { success: true, message: 'Formulario eliminado' };
  }

  // ── Asignaciones ─────────────────────────────────────────────────────

  async getAsignaciones(user: any, page = 1, limit = 50) {
    const offset = (page - 1) * limit;
    const params: any[] = [limit, offset];
    let sql = `
      SELECT a.id, a.formulario_id as "formularioId", a.familia_id as "familiaId",
             a.miembro_id as "miembroId",
             a.estado, a.created_at as "createdAt",
             f.nombre as familia_nombre,
             m.nombre as miembro_nombre, m.apellido as miembro_apellido,
             form.titulo as formulario_titulo,
             form.alcance as formulario_alcance
        FROM asignaciones a
        INNER JOIN familias f ON a.familia_id = f.id
        INNER JOIN formularios form ON a.formulario_id = form.id
        LEFT JOIN miembros m ON a.miembro_id = m.id`;
    if (!esAdmin(user.rol)) {
      sql += `
        WHERE f.consejo_id IN (
          SELECT uc.consejo_id FROM usuarios_consejos uc
           WHERE uc.usuario_id = $3 AND uc.activo = TRUE
        )`;
      params.push(user.id);
    }
    sql += ` ORDER BY a.id DESC LIMIT $1 OFFSET $2`;
    const res = await this.db.query(sql, params);
    return {
      success: true,
      data: res.rows.map((row) => ({
        id: row.id,
        formularioId: row.formularioId,
        familiaId: row.familiaId,
        miembroId: row.miembroId ?? null,
        estado: row.estado,
        createdAt: row.createdAt,
        familia: { id: row.familiaId, nombre: row.familia_nombre },
        miembro: row.miembroId
          ? { id: row.miembroId, nombre: row.miembro_nombre, apellido: row.miembro_apellido }
          : null,
        formulario: {
          id: row.formularioId,
          titulo: row.formulario_titulo,
          alcance: row.formulario_alcance,
        },
      })),
    };
  }

  private async findAsignacion(id: number, user: any) {
    if (Number.isNaN(id)) return null;
    const params: any[] = [id];
    let sql = `
      SELECT a.id, a.formulario_id as "formularioId", a.familia_id as "familiaId",
             a.miembro_id as "miembroId",
             a.estado, a.created_at as "createdAt",
             f.nombre as familia_nombre,
             m.nombre as miembro_nombre, m.apellido as miembro_apellido,
             form.titulo as formulario_titulo,
             form.descripcion as formulario_descripcion,
             form.alcance as formulario_alcance
        FROM asignaciones a
        INNER JOIN familias f ON a.familia_id = f.id
        INNER JOIN formularios form ON a.formulario_id = form.id
        LEFT JOIN miembros m ON a.miembro_id = m.id
       WHERE a.id = $1`;
    if (!esAdmin(user.rol)) {
      sql += `
        AND f.consejo_id IN (
          SELECT uc.consejo_id FROM usuarios_consejos uc
           WHERE uc.usuario_id = $2 AND uc.activo = TRUE
        )`;
      params.push(user.id);
    }
    const res = await this.db.query(sql, params);
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    return {
      id: row.id,
      formularioId: row.formularioId,
      familiaId: row.familiaId,
      miembroId: row.miembroId ?? null,
      estado: row.estado,
      createdAt: row.createdAt,
      familia: { id: row.familiaId, nombre: row.familia_nombre },
      miembro: row.miembroId
        ? { id: row.miembroId, nombre: row.miembro_nombre, apellido: row.miembro_apellido }
        : null,
      formulario: {
        id: row.formularioId,
        titulo: row.formulario_titulo,
        descripcion: row.formulario_descripcion,
        alcance: row.formulario_alcance,
      },
    };
  }

  async getAsignacionById(rawId: any, user: any) {
    const asignacion = await this.findAsignacion(this.parseId(rawId), user);
    if (!asignacion) {
      throw new HttpException({ success: false, message: 'Asignación no encontrada' }, HttpStatus.NOT_FOUND);
    }
    const formulario = await this.findFormulario(asignacion.formularioId);
    return { success: true, data: { ...asignacion, formulario } };
  }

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

  async getByFamilia(rawId: any, user: any) {
    const familiaId = Number(rawId);
    if (!Number.isInteger(familiaId) || familiaId <= 0) {
      throw badRequest('familiaId es requerido');
    }
    if (!(await this.familiaTieneAcceso(familiaId, user))) {
      throw new HttpException(
        { success: false, code: 'FAMILY_ACCESS_DENIED', message: 'No tienes acceso a esta familia' },
        HttpStatus.FORBIDDEN,
      );
    }

    const res = await this.db.query(
      `SELECT a.id, a.formulario_id as "formularioId", a.familia_id as "familiaId",
              a.miembro_id as "asignacionMiembroId",
              a.estado as "asignacionEstado", a.created_at as "createdAt",
              form.titulo as formulario_titulo,
              form.alcance as formulario_alcance,
              form.descripcion as formulario_descripcion,
              f.nombre as familia_nombre,
              m.id as miembro_id, m.nombre as miembro_nombre, m.apellido as miembro_apellido,
              (r.id IS NOT NULL) as respondido
         FROM asignaciones a
         INNER JOIN formularios form ON a.formulario_id = form.id
         INNER JOIN familias f ON a.familia_id = f.id
         LEFT JOIN miembros m ON (
           (a.miembro_id IS NOT NULL AND m.id = a.miembro_id)
           OR (a.miembro_id IS NULL AND m.familia_id = a.familia_id)
         )
         LEFT JOIN respuestas r ON r.asignacion_id = a.id AND r.miembro_id = m.id
        WHERE a.familia_id = $1 AND form.activo = TRUE
        ORDER BY form.titulo, m.jefe_familia DESC, m.id ASC`,
      [familiaId],
    );

    const grouped: Record<string, any> = {};
    for (const row of res.rows) {
      const fId = row.formularioId;
      if (!grouped[fId]) {
        grouped[fId] = {
          formulario: {
            id: fId,
            titulo: row.formulario_titulo,
            alcance: row.formulario_alcance,
            descripcion: row.formulario_descripcion,
          },
          asignaciones: [],
          totalMiembros: 0,
          respondidos: 0,
        };
      }
      const estadoItem = row.miembro_id
        ? (row.respondido ? 'completado' : 'pendiente')
        : row.asignacionEstado;
      grouped[fId].asignaciones.push({
        id: row.id,
        formularioId: fId,
        familiaId: row.familiaId,
        miembroId: row.miembro_id ?? row.asignacionMiembroId ?? null,
        estado: estadoItem,
        createdAt: row.createdAt,
        familia: { id: row.familiaId, nombre: row.familia_nombre },
        miembro: row.miembro_id
          ? { id: row.miembro_id, nombre: row.miembro_nombre, apellido: row.miembro_apellido }
          : null,
      });
      if (row.miembro_id) {
        grouped[fId].totalMiembros++;
        if (row.respondido) grouped[fId].respondidos++;
      } else if (row.asignacionEstado === 'completado') {
        grouped[fId].respondidos++;
      }
    }
    return { success: true, data: Object.values(grouped) };
  }

  async asignar(body: any, user: any) {
    const { formularioId, familiaId, miembroId } = body || {};
    if (!formularioId || !familiaId) {
      throw badRequest('Formulario y familia son requeridos');
    }
    const formId = parseInt(formularioId, 10);
    const famId = parseInt(familiaId, 10);

    const formulario = await this.findFormulario(formId);
    if (!formulario) {
      throw new HttpException({ success: false, message: 'Formulario no encontrado' }, HttpStatus.NOT_FOUND);
    }
    if (!(await this.familiaTieneAcceso(famId, user))) {
      throw new HttpException(
        { success: false, code: 'FAMILY_ACCESS_DENIED', message: 'No tienes acceso a la familia seleccionada' },
        HttpStatus.FORBIDDEN,
      );
    }

    let miembroAsignado: number | null = null;
    if (formulario.alcance === 'individual') {
      const parsedMiembro = Number(miembroId);
      if (!Number.isInteger(parsedMiembro) || parsedMiembro <= 0) {
        throw badRequest('Debes seleccionar un miembro específico para asignar un formulario individual', 'MEMBER_REQUIRED');
      }
      const mRes = await this.db.query(
        'SELECT id FROM miembros WHERE id = $1 AND familia_id = $2 LIMIT 1',
        [parsedMiembro, famId],
      );
      if (mRes.rows.length === 0) {
        throw badRequest('El miembro seleccionado no pertenece a la familia', 'MEMBER_FAMILY_MISMATCH');
      }
      miembroAsignado = parsedMiembro;
    }

    const res = await this.db.query(
      `INSERT INTO asignaciones (formulario_id, familia_id, miembro_id, asignado_por)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (formulario_id, familia_id, (COALESCE(miembro_id, 0)))
       DO UPDATE SET estado = 'pendiente',
                     asignado_por = EXCLUDED.asignado_por,
                     completado_por = NULL,
                     completado_en = NULL,
                     created_at = CURRENT_TIMESTAMP
       RETURNING id, formulario_id as "formularioId", familia_id as "familiaId",
                 miembro_id as "miembroId", estado, created_at as "createdAt"`,
      [formId, famId, miembroAsignado, user?.id ?? null],
    );
    return { success: true, data: res.rows[0] };
  }

  // ── Respuestas ───────────────────────────────────────────────────────

  /**
   * Guarda respuestas con clave = `pregunta.id` (no la etiqueta).
   * Re-responder actualiza la misma fila (incluido alcance familiar con
   * miembro_id NULL) y marca la asignación como completada.
   */
  async responder(rawId: any, body: any, user: any) {
    const asignacionId = this.parseId(rawId);
    const { respuestas, miembroId } = body || {};

    if (!respuestas) throw badRequest('Respuestas son requeridas');

    const asignacion = await this.findAsignacion(asignacionId, user);
    if (!asignacion) {
      throw new HttpException({ success: false, message: 'Asignación no encontrada' }, HttpStatus.NOT_FOUND);
    }

    if (typeof respuestas !== 'object' || Array.isArray(respuestas)) {
      throw badRequest('Las respuestas deben ser un objeto');
    }

    let miembro: number | null = null;
    if (miembroId !== null && miembroId !== undefined && miembroId !== '') {
      const parsed = Number(miembroId);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw badRequest('ID de miembro inválido', 'INVALID_MEMBER_ID');
      }
      miembro = parsed;
    }

    const cliente = await this.db.connect();
    try {
      await cliente.query('BEGIN');

      const asigQuery = `
        SELECT a.id, a.familia_id as "familiaId", a.miembro_id as "asignacionMiembroId",
               f.consejo_id as "consejoId",
               f.activo as "familiaActiva",
               form.alcance as "alcance",
               form.activo as "formularioActivo"
          FROM asignaciones a
          INNER JOIN familias f ON f.id = a.familia_id
          INNER JOIN formularios form ON form.id = a.formulario_id
         WHERE a.id = $1
          ${!esAdmin(user.rol) ? `
           AND f.consejo_id IN (
             SELECT uc.consejo_id FROM usuarios_consejos uc
              WHERE uc.usuario_id = $2 AND uc.activo = TRUE
           )` : ''}
         FOR UPDATE OF a`;
      const asigRes = await cliente.query(
        asigQuery,
        esAdmin(user.rol) ? [asignacionId] : [asignacionId, user.id],
      );
      if (asigRes.rows.length === 0) {
        throw new HttpException(
          {
            success: false,
            code: 'ASSIGNMENT_ACCESS_DENIED',
            message: 'No tienes acceso a la asignación seleccionada',
          },
          HttpStatus.FORBIDDEN,
        );
      }
      const asig = asigRes.rows[0];

      if (asig.formularioActivo === false) {
        throw badRequest('Este formulario está desactivado y no acepta nuevas respuestas', 'FORM_INACTIVE');
      }
      if (asig.familiaActiva === false) {
        throw badRequest('Esta familia está desactivada', 'FAMILY_INACTIVE');
      }

      if (asig.alcance === 'individual') {
        if (asig.asignacionMiembroId) {
          if (miembro !== null && miembro !== asig.asignacionMiembroId) {
            throw badRequest(
              'Esta asignación individual pertenece a otro miembro de la familia',
              'MEMBER_MISMATCH',
            );
          }
          miembro = asig.asignacionMiembroId;
        } else if (miembro === null) {
          throw badRequest('Debes seleccionar un miembro para responder un formulario individual', 'MEMBER_REQUIRED');
        }
      } else if (asig.alcance === 'familiar' && miembro === null) {
        throw badRequest('Debes seleccionar el miembro de la familia que responde este formulario', 'MEMBER_REQUIRED');
      }

      if (miembro !== null) {
        const miembroRes = await cliente.query(
          'SELECT id FROM miembros WHERE id = $1 AND familia_id = $2 LIMIT 1',
          [miembro, asig.familiaId],
        );
        if (miembroRes.rows.length === 0) {
          throw badRequest(
            'El miembro no pertenece a la familia de la asignación',
            'MEMBER_FAMILY_MISMATCH',
          );
        }
      }

      const preguntasFormRes = await cliente.query(
        'SELECT id, label, requerido FROM preguntas WHERE formulario_id = $1 AND activo = TRUE',
        [asignacion.formularioId],
      );
      const preguntasActivas = new Map<string, { label: string; requerido: boolean }>(
        preguntasFormRes.rows.map((p: any) => [p.id, { label: p.label, requerido: Boolean(p.requerido) }]),
      );

      const claves = Object.keys(respuestas);
      const invalidas = claves.filter((k) => !preguntasActivas.has(k));
      if (invalidas.length > 0) {
        throw badRequest(
          'Las respuestas contienen preguntas que no pertenecen al formulario o están desactivadas',
          'INVALID_QUESTION_KEYS',
        );
      }

      for (const [pregId, meta] of preguntasActivas.entries()) {
        if (!meta.requerido) continue;
        const val = respuestas[pregId];
        const vacio =
          val === undefined ||
          val === null ||
          (typeof val === 'string' && val.trim() === '') ||
          (Array.isArray(val) && val.length === 0);
        if (vacio) {
          throw badRequest(`La pregunta "${meta.label}" es obligatoria`, 'REQUIRED_QUESTION_MISSING');
        }
      }

      const res = await cliente.query(
        `INSERT INTO respuestas (asignacion_id, miembro_id, respuestas)
         VALUES ($1, $2, $3)
         ON CONFLICT (asignacion_id, (COALESCE(miembro_id, 0)))
         DO UPDATE SET respuestas = EXCLUDED.respuestas, completado_en = CURRENT_TIMESTAMP
         RETURNING id, asignacion_id as "asignacionId", miembro_id as "miembroId",
                   respuestas, completado_en as "completadoEn"`,
        [asignacionId, miembro, JSON.stringify(respuestas)],
      );

      let nuevoEstado: 'completado' | 'en_progreso' = 'completado';
      if (asig.alcance === 'familiar') {
        const [{ rows: totalMiembros }, { rows: respondidos }] = await Promise.all([
          cliente.query('SELECT COUNT(*)::int AS total FROM miembros WHERE familia_id = $1', [asig.familiaId]),
          cliente.query(
            'SELECT COUNT(DISTINCT miembro_id)::int AS total FROM respuestas WHERE asignacion_id = $1 AND miembro_id IS NOT NULL',
            [asignacionId],
          ),
        ]);
        const tot = totalMiembros[0]?.total ?? 0;
        const resp = respondidos[0]?.total ?? 0;
        nuevoEstado = tot > 0 && resp >= tot ? 'completado' : 'en_progreso';
      }

      if (nuevoEstado === 'completado') {
        await cliente.query(
          `UPDATE asignaciones
              SET estado = 'completado',
                  completado_por = $2,
                  completado_en = CURRENT_TIMESTAMP
            WHERE id = $1`,
          [asignacionId, user?.id ?? null],
        );
      } else {
        await cliente.query(`UPDATE asignaciones SET estado = $2 WHERE id = $1`, [asignacionId, nuevoEstado]);
      }
      await cliente.query('COMMIT');
      return { success: true, data: res.rows[0] };
    } catch (error) {
      try {
        await cliente.query('ROLLBACK');
      } catch {
        /* ya se hizo rollback */
      }
      throw error;
    } finally {
      cliente.release();
    }
  }
}
