import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';

const TABLAS: Record<string, string> = {
  sexos: 'cat_sexos',
  parentescos: 'cat_parentescos',
  'estados-civiles': 'cat_estados_civiles',
  'niveles-educativos': 'cat_niveles_educativos',
  ocupaciones: 'cat_ocupaciones',
  'tipos-vivienda': 'cat_tipos_vivienda',
  'tipos-discapacidad': 'cat_tipos_discapacidad',
  'preguntas-seguridad': 'cat_preguntas_seguridad',
};

const SLUGS_RESERVADOS = new Set(['definicion', 'preguntas-seguridad']);

function generarSlug(nombre: string): string {
  return String(nombre || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

@Injectable()
export class CatalogosService {
  constructor(private readonly db: DatabaseService) {}

  private tablaSistema(slug: string): string | null {
    return Object.prototype.hasOwnProperty.call(TABLAS, slug) ? TABLAS[slug] : null;
  }

  private async buscarDefinicionPorSlug(slug: string) {
    const res = await this.db.query(
      `SELECT id, slug, nombre, descripcion, es_sistema, activo, created_at
         FROM catalogos_definicion
        WHERE slug = $1
        LIMIT 1`,
      [slug],
    );
    return res.rows[0] ?? null;
  }

  private async obtenerElementosDeDefinicion(def: { id: number; slug: string }) {
    const tabla = this.tablaSistema(def.slug);
    if (tabla) {
      const res = await this.db.query(`SELECT id, nombre, activo FROM ${tabla} ORDER BY id ASC`);
      return res.rows;
    }
    const res = await this.db.query(
      `SELECT id, nombre, activo FROM catalogos_elementos WHERE catalogo_id = $1 ORDER BY id ASC`,
      [def.id],
    );
    return res.rows;
  }

  private async sincronizarElementos(
    cliente: any,
    def: { id: number; slug: string },
    elementosRaw: any[],
  ) {
    const limpios = elementosRaw
      .map((e) => ({
        id: Number.isInteger(Number(e?.id)) && Number(e?.id) > 0 ? Number(e.id) : null,
        nombre: String(e?.nombre ?? '').trim(),
      }))
      .filter((e) => e.nombre.length > 0);

    // Evitar duplicados en la misma lista (case-insensitive)
    const vistos = new Set<string>();
    const unicos: { id: number | null; nombre: string }[] = [];
    for (const item of limpios) {
      const key = item.nombre.toLowerCase();
      if (vistos.has(key)) continue;
      vistos.add(key);
      unicos.push(item);
    }

    const tabla = this.tablaSistema(def.slug);
    if (tabla) {
      const idsConservar = unicos.filter((u) => u.id !== null).map((u) => u.id as number);
      if (idsConservar.length > 0) {
        await cliente.query(`DELETE FROM ${tabla} WHERE NOT (id = ANY($1::int[]))`, [idsConservar]);
      } else {
        await cliente.query(`DELETE FROM ${tabla}`);
      }
      for (const item of unicos) {
        if (item.id !== null) {
          await cliente.query(`UPDATE ${tabla} SET nombre = $1, activo = TRUE WHERE id = $2`, [
            item.nombre,
            item.id,
          ]);
        } else {
          await cliente.query(
            `INSERT INTO ${tabla} (nombre, activo) VALUES ($1, TRUE) ON CONFLICT (nombre) DO UPDATE SET activo = TRUE`,
            [item.nombre],
          );
        }
      }
      return;
    }

    const idsConservar = unicos.filter((u) => u.id !== null).map((u) => u.id as number);
    if (idsConservar.length > 0) {
      await cliente.query(
        `DELETE FROM catalogos_elementos WHERE catalogo_id = $1 AND NOT (id = ANY($2::int[]))`,
        [def.id, idsConservar],
      );
    } else {
      await cliente.query(`DELETE FROM catalogos_elementos WHERE catalogo_id = $1`, [def.id]);
    }
    for (const item of unicos) {
      if (item.id !== null) {
        await cliente.query(
          `UPDATE catalogos_elementos SET nombre = $1, activo = TRUE WHERE id = $2 AND catalogo_id = $3`,
          [item.nombre, item.id, def.id],
        );
      } else {
        await cliente.query(
          `INSERT INTO catalogos_elementos (catalogo_id, nombre, activo)
           VALUES ($1, $2, TRUE)
           ON CONFLICT (catalogo_id, nombre) DO UPDATE SET activo = TRUE`,
          [def.id, item.nombre],
        );
      }
    }
  }

  // ── Definiciones de catálogos ──────────────────────────────────────────

  async listarDefiniciones() {
    const res = await this.db.query(
      `SELECT d.id, d.slug, d.nombre, d.descripcion, d.es_sistema, d.activo, d.created_at,
              (SELECT COUNT(*)::int FROM catalogos_elementos e WHERE e.catalogo_id = d.id) AS custom_count
         FROM catalogos_definicion d
        ORDER BY d.es_sistema DESC, d.id ASC`,
    );

    const data = await Promise.all(
      res.rows.map(async (row) => {
        const tabla = this.tablaSistema(row.slug);
        let numElementos = row.custom_count ?? 0;
        if (tabla) {
          const countRes = await this.db.query(`SELECT COUNT(*)::int AS total FROM ${tabla}`);
          numElementos = countRes.rows[0]?.total ?? 0;
        }
        return {
          id: row.id,
          slug: row.slug,
          nombre: row.nombre,
          descripcion: row.descripcion,
          esSistema: Boolean(row.es_sistema),
          activo: row.activo !== false,
          numElementos,
          createdAt: row.created_at,
        };
      }),
    );

    return { success: true, data };
  }

  async listarActivosConElementos() {
    const res = await this.db.query(
      `SELECT id, slug, nombre, descripcion, es_sistema, activo
         FROM catalogos_definicion
        WHERE activo = TRUE
        ORDER BY es_sistema DESC, id ASC`,
    );

    const data = await Promise.all(
      res.rows.map(async (row) => {
        const tabla = this.tablaSistema(row.slug);
        let elementos: { id: number; nombre: string }[] = [];
        if (tabla) {
          const elRes = await this.db.query(
            `SELECT id, nombre FROM ${tabla} WHERE activo = TRUE ORDER BY id ASC`,
          );
          elementos = elRes.rows;
        } else {
          const elRes = await this.db.query(
            `SELECT id, nombre FROM catalogos_elementos WHERE catalogo_id = $1 AND activo = TRUE ORDER BY id ASC`,
            [row.id],
          );
          elementos = elRes.rows;
        }
        return {
          id: row.id,
          slug: row.slug,
          nombre: row.nombre,
          descripcion: row.descripcion,
          esSistema: Boolean(row.es_sistema),
          activo: true,
          elementos,
        };
      }),
    );

    return { success: true, data };
  }

  async obtenerDefinicionPorId(rawId: any) {
    const id = parseInt(rawId, 10);
    if (!Number.isInteger(id) || id <= 0) {
      throw new HttpException({ success: false, message: 'ID de catálogo inválido' }, HttpStatus.BAD_REQUEST);
    }
    const res = await this.db.query(
      `SELECT id, slug, nombre, descripcion, es_sistema, activo, created_at
         FROM catalogos_definicion
        WHERE id = $1`,
      [id],
    );
    if (res.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Catálogo no encontrado' }, HttpStatus.NOT_FOUND);
    }
    const def = res.rows[0];
    const elementos = await this.obtenerElementosDeDefinicion(def);
    return {
      success: true,
      data: {
        id: def.id,
        slug: def.slug,
        nombre: def.nombre,
        descripcion: def.descripcion,
        esSistema: Boolean(def.es_sistema),
        activo: def.activo !== false,
        numElementos: elementos.length,
        elementos,
        createdAt: def.created_at,
      },
    };
  }

  async obtenerDefinicion(slug: string) {
    if (slug === 'preguntas-seguridad') {
      return {
        success: true,
        data: {
          id: 0,
          slug: 'preguntas-seguridad',
          nombre: 'Preguntas de Seguridad',
          descripcion: 'Define las preguntas de seguridad disponibles para recuperar la contraseña de los usuarios.',
          esSistema: true,
          activo: true,
        },
      };
    }
    const def = await this.buscarDefinicionPorSlug(slug);
    if (!def) {
      throw new HttpException({ success: false, message: 'Catálogo no encontrado' }, HttpStatus.NOT_FOUND);
    }
    const elementos = await this.obtenerElementosDeDefinicion(def);
    return {
      success: true,
      data: {
        id: def.id,
        slug: def.slug,
        nombre: def.nombre,
        descripcion: def.descripcion,
        esSistema: Boolean(def.es_sistema),
        activo: def.activo !== false,
        numElementos: elementos.length,
        elementos,
        createdAt: def.created_at,
      },
    };
  }

  async crearDefinicion(body: any) {
    const nombre = String(body?.nombre || '').trim();
    const descripcion = body?.descripcion ? String(body.descripcion).trim() : null;
    const activo = body?.activo !== undefined ? Boolean(body.activo) : true;
    const elementos = Array.isArray(body?.elementos) ? body.elementos : [];

    if (!nombre) {
      throw new HttpException({ success: false, message: 'El título del catálogo es requerido' }, HttpStatus.BAD_REQUEST);
    }

    let slug = generarSlug(nombre);
    if (!slug || SLUGS_RESERVADOS.has(slug)) {
      slug = `catalogo-${Date.now()}`;
    }

    const existe = await this.buscarDefinicionPorSlug(slug);
    if (existe || this.tablaSistema(slug)) {
      throw new HttpException(
        { success: false, message: 'Ya existe un catálogo con ese título' },
        HttpStatus.BAD_REQUEST,
      );
    }

    const cliente = await this.db.connect();
    try {
      await cliente.query('BEGIN');
      const res = await cliente.query(
        `INSERT INTO catalogos_definicion (slug, nombre, descripcion, es_sistema, activo)
         VALUES ($1, $2, $3, FALSE, $4)
         RETURNING id, slug, nombre, descripcion, es_sistema, activo, created_at`,
        [slug, nombre, descripcion, activo],
      );
      const row = res.rows[0];
      if (elementos.length > 0) {
        await this.sincronizarElementos(cliente, row, elementos);
      }
      await cliente.query('COMMIT');
      const elementosGuardados = await this.obtenerElementosDeDefinicion(row);
      return {
        success: true,
        data: {
          id: row.id,
          slug: row.slug,
          nombre: row.nombre,
          descripcion: row.descripcion,
          esSistema: Boolean(row.es_sistema),
          activo: row.activo !== false,
          numElementos: elementosGuardados.length,
          elementos: elementosGuardados,
          createdAt: row.created_at,
        },
      };
    } catch (error) {
      try {
        await cliente.query('ROLLBACK');
      } catch {
        /* noop */
      }
      throw error;
    } finally {
      cliente.release();
    }
  }

  async actualizarDefinicion(rawId: any, body: any) {
    const id = parseInt(rawId, 10);
    if (!Number.isInteger(id) || id <= 0) {
      throw new HttpException({ success: false, message: 'ID de catálogo inválido' }, HttpStatus.BAD_REQUEST);
    }

    const actualRes = await this.db.query(
      `SELECT id, slug, nombre, descripcion, es_sistema, activo FROM catalogos_definicion WHERE id = $1`,
      [id],
    );
    if (actualRes.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Catálogo no encontrado' }, HttpStatus.NOT_FOUND);
    }
    const actual = actualRes.rows[0];

    const nombre = body?.nombre !== undefined ? String(body.nombre).trim() : null;
    if (nombre !== null && !nombre) {
      throw new HttpException({ success: false, message: 'El título del catálogo no puede estar vacío' }, HttpStatus.BAD_REQUEST);
    }
    const descripcion = body?.descripcion !== undefined ? String(body.descripcion || '').trim() || null : undefined;
    const activo = body?.activo !== undefined ? Boolean(body.activo) : null;
    const tieneElementos = Array.isArray(body?.elementos);

    const cliente = await this.db.connect();
    try {
      await cliente.query('BEGIN');
      const res = await cliente.query(
        `UPDATE catalogos_definicion
            SET nombre = COALESCE($1, nombre),
                descripcion = CASE WHEN $2::boolean THEN $3 ELSE descripcion END,
                activo = COALESCE($4, activo)
          WHERE id = $5
          RETURNING id, slug, nombre, descripcion, es_sistema, activo, created_at`,
        [nombre, descripcion !== undefined, descripcion ?? null, activo, id],
      );
      const row = res.rows[0];
      if (tieneElementos) {
        await this.sincronizarElementos(cliente, actual, body.elementos);
      }
      await cliente.query('COMMIT');
      const elementosGuardados = await this.obtenerElementosDeDefinicion(row);
      return {
        success: true,
        data: {
          id: row.id,
          slug: row.slug,
          nombre: row.nombre,
          descripcion: row.descripcion,
          esSistema: Boolean(row.es_sistema),
          activo: row.activo !== false,
          numElementos: elementosGuardados.length,
          elementos: elementosGuardados,
          createdAt: row.created_at,
        },
      };
    } catch (error) {
      try {
        await cliente.query('ROLLBACK');
      } catch {
        /* noop */
      }
      throw error;
    } finally {
      cliente.release();
    }
  }

  async eliminarDefinicion(rawId: any) {
    const id = parseInt(rawId, 10);
    if (!Number.isInteger(id) || id <= 0) {
      throw new HttpException({ success: false, message: 'ID de catálogo inválido' }, HttpStatus.BAD_REQUEST);
    }
    const actualRes = await this.db.query(
      `SELECT id FROM catalogos_definicion WHERE id = $1`,
      [id],
    );
    if (actualRes.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Catálogo no encontrado' }, HttpStatus.NOT_FOUND);
    }
    await this.db.query(`DELETE FROM catalogos_definicion WHERE id = $1`, [id]);
    return { success: true, message: 'Catálogo eliminado' };
  }

  // ── Elementos de cada catálogo (usado por Preguntas de Seguridad y selects) ──

  async getAll(slug: string) {
    const tabla = this.tablaSistema(slug);
    if (tabla) {
      const res = await this.db.query(`SELECT id, nombre, activo FROM ${tabla} ORDER BY id ASC`);
      return { success: true, data: res.rows };
    }
    const def = await this.buscarDefinicionPorSlug(slug);
    if (!def) {
      throw new HttpException({ success: false, message: 'Catálogo no encontrado' }, HttpStatus.NOT_FOUND);
    }
    const res = await this.db.query(
      `SELECT id, nombre, activo FROM catalogos_elementos WHERE catalogo_id = $1 ORDER BY id ASC`,
      [def.id],
    );
    return { success: true, data: res.rows };
  }

  async getActive(slug: string) {
    const tabla = this.tablaSistema(slug);
    if (tabla) {
      const res = await this.db.query(`SELECT id, nombre FROM ${tabla} WHERE activo = true ORDER BY nombre ASC`);
      return { success: true, data: res.rows };
    }
    const def = await this.buscarDefinicionPorSlug(slug);
    if (!def) {
      throw new HttpException({ success: false, message: 'Catálogo no encontrado' }, HttpStatus.NOT_FOUND);
    }
    const res = await this.db.query(
      `SELECT id, nombre FROM catalogos_elementos WHERE catalogo_id = $1 AND activo = true ORDER BY nombre ASC`,
      [def.id],
    );
    return { success: true, data: res.rows };
  }

  async create(slug: string, nombre: any) {
    const limpio = String(nombre || '').trim();
    if (!limpio) {
      throw new HttpException({ success: false, message: 'El nombre es requerido' }, HttpStatus.BAD_REQUEST);
    }

    const tabla = this.tablaSistema(slug);
    try {
      if (tabla) {
        const res = await this.db.query(
          `INSERT INTO ${tabla} (nombre) VALUES ($1) RETURNING id, nombre, activo`,
          [limpio],
        );
        return { success: true, data: res.rows[0] };
      }
      const def = await this.buscarDefinicionPorSlug(slug);
      if (!def) {
        throw new HttpException({ success: false, message: 'Catálogo no encontrado' }, HttpStatus.NOT_FOUND);
      }
      const res = await this.db.query(
        `INSERT INTO catalogos_elementos (catalogo_id, nombre) VALUES ($1, $2) RETURNING id, nombre, activo`,
        [def.id, limpio],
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
    const id = parseInt(rawId, 10);
    const { nombre, activo } = body || {};
    const tabla = this.tablaSistema(slug);

    if (tabla) {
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

    const def = await this.buscarDefinicionPorSlug(slug);
    if (!def) {
      throw new HttpException({ success: false, message: 'Catálogo no encontrado' }, HttpStatus.NOT_FOUND);
    }
    const res = await this.db.query(
      `UPDATE catalogos_elementos
          SET nombre = COALESCE($1, nombre),
              activo = COALESCE($2, activo)
        WHERE id = $3 AND catalogo_id = $4
        RETURNING id, nombre, activo`,
      [nombre ?? null, activo !== undefined ? activo : null, Number.isInteger(id) ? id : -1, def.id],
    );
    if (res.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Registro no encontrado' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, data: res.rows[0] };
  }

  async delete(slug: string, rawId: any) {
    const id = parseInt(rawId, 10);
    const tabla = this.tablaSistema(slug);
    if (tabla) {
      if (Number.isInteger(id)) {
        await this.db.query(`DELETE FROM ${tabla} WHERE id = $1`, [id]);
      }
      return { success: true, message: 'Registro eliminado' };
    }

    const def = await this.buscarDefinicionPorSlug(slug);
    if (!def) {
      throw new HttpException({ success: false, message: 'Catálogo no encontrado' }, HttpStatus.NOT_FOUND);
    }
    if (Number.isInteger(id)) {
      await this.db.query(`DELETE FROM catalogos_elementos WHERE id = $1 AND catalogo_id = $2`, [id, def.id]);
    }
    return { success: true, message: 'Registro eliminado' };
  }
}
