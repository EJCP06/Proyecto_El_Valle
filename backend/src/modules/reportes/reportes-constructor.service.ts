import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';
import { AuditService } from '../../common/audit/audit.service';
import { esAdmin } from '../../common/auth/alcance.service';

export interface ColumnaMeta {
  clave: string;
  titulo: string;
  grupo: 'base' | 'catalogo' | 'formulario';
  defecto?: boolean;
}

export interface ReglaFiltro {
  campo: string;
  operador: 'igual' | 'diferente' | 'contiene' | 'entre' | 'mayor_igual' | 'menor_igual';
  valor: string;
  valorHasta?: string;
}

export interface ConsultaConstructorPayload {
  reglas?: ReglaFiltro[];
  formularioId?: number | null;
  formularioIds?: number[];
  soloRespondidos?: boolean;
  columnas?: string[];
  page?: number;
  limit?: number;
  titulo?: string;
  institucion?: string;
  formato?: 'pdf' | 'xlsx';
}

const COLUMNAS_BASE: ColumnaMeta[] = [
  { clave: 'nombres', titulo: 'Nombres', grupo: 'base', defecto: true },
  { clave: 'apellidos', titulo: 'Apellidos', grupo: 'base', defecto: true },
  { clave: 'cedula', titulo: 'Cédula', grupo: 'base', defecto: true },
  { clave: 'sexo', titulo: 'Sexo', grupo: 'base', defecto: true },
  { clave: 'edad', titulo: 'Edad', grupo: 'base', defecto: true },
  { clave: 'fecha_nacimiento', titulo: 'Fecha de nacimiento', grupo: 'base', defecto: true },
  { clave: 'telefono', titulo: 'Teléfono', grupo: 'base', defecto: true },
  { clave: 'email', titulo: 'Correo electrónico', grupo: 'base' },
  { clave: 'rol_familia', titulo: 'Rol familiar', grupo: 'base' },
  { clave: 'familia', titulo: 'Familia', grupo: 'base' },
  { clave: 'representante', titulo: 'Representante', grupo: 'base' },
  { clave: 'direccion', titulo: 'Dirección', grupo: 'base', defecto: true },
  { clave: 'consejo', titulo: 'Consejo Comunal', grupo: 'base', defecto: true },
];

const SLUG_A_COLUMNA_MIEMBRO: Record<string, string> = {
  parentescos: 'parentesco',
  'estados-civiles': 'estado_civil',
  'niveles-educativos': 'nivel_educativo',
  ocupaciones: 'ocupacion',
  sexos: 'sexo',
};

const TABLA_BASE_POR_SLUG: Record<string, string> = {
  parentescos: 'cat_parentescos',
  'estados-civiles': 'cat_estados_civiles',
  'niveles-educativos': 'cat_niveles_educativos',
  ocupaciones: 'cat_ocupaciones',
  'tipos-vivienda': 'cat_tipos_vivienda',
  'tipos-discapacidad': 'cat_tipos_discapacidad',
  sexos: 'cat_sexos',
};

@Injectable()
export class ReportesConstructorService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private async alcanceConsejos(user: any): Promise<number[] | null> {
    if (esAdmin(user?.rol)) return null;
    const res = await this.db.query(
      `SELECT uc.consejo_id
         FROM usuarios_consejos uc
         INNER JOIN consejos_comunales c ON c.id = uc.consejo_id AND c.activo = TRUE
        WHERE uc.usuario_id = $1 AND uc.activo = TRUE
        ORDER BY uc.consejo_id`,
      [user.id],
    );
    const ids = res.rows.map((r: any) => Number(r.consejo_id));
    return ids.length > 0 ? ids : [-1];
  }

  private async cargarCatalogosActivos() {
    const defsRes = await this.db.query(
      `SELECT id, slug, nombre, es_sistema
         FROM catalogos_definicion
        WHERE activo = TRUE
          AND slug <> 'preguntas-seguridad'
        ORDER BY es_sistema DESC, id ASC`,
    );

    const resultado: Array<{
      id: number;
      slug: string;
      nombre: string;
      opciones: Array<{ value: string; label: string }>;
    }> = [];

    for (const def of defsRes.rows) {
      const tablaBase = TABLA_BASE_POR_SLUG[def.slug];
      let opciones: Array<{ value: string; label: string }> = [];
      if (tablaBase) {
        const itemsRes = await this.db.query(
          `SELECT nombre FROM ${tablaBase} WHERE activo = TRUE ORDER BY id ASC`,
        );
        opciones = itemsRes.rows.map((r: any) => ({
          value: String(r.nombre),
          label: String(r.nombre),
        }));
      } else {
        const itemsRes = await this.db.query(
          `SELECT nombre FROM catalogos_elementos WHERE catalogo_id = $1 AND activo = TRUE ORDER BY id ASC`,
          [def.id],
        );
        opciones = itemsRes.rows.map((r: any) => ({
          value: String(r.nombre),
          label: String(r.nombre),
        }));
      }
      resultado.push({
        id: Number(def.id),
        slug: String(def.slug),
        nombre: String(def.nombre),
        opciones,
      });
    }

    return resultado;
  }

  async getMetadatos(user: any) {
    const alcance = await this.alcanceConsejos(user);

    const consejosSql =
      alcance === null
        ? `SELECT id, nombre FROM consejos_comunales WHERE activo = TRUE ORDER BY nombre ASC`
        : `SELECT id, nombre FROM consejos_comunales WHERE activo = TRUE AND id = ANY($1::int[]) ORDER BY nombre ASC`;
    const consejosParams = alcance === null ? [] : [alcance];

    const [consejosRes, catalogos, formsRes, preguntasRes] = await Promise.all([
      this.db.query(consejosSql, consejosParams),
      this.cargarCatalogosActivos(),
      this.db.query(
        `SELECT id, titulo, descripcion, alcance
           FROM formularios
          WHERE activo = TRUE
          ORDER BY id DESC`,
      ),
      this.db.query(
        `SELECT id, formulario_id, label, tipo, opciones, orden
           FROM preguntas
          WHERE activo = TRUE
          ORDER BY orden ASC, id ASC`,
      ),
    ]);

    const preguntasPorForm = new Map<number, any[]>();
    for (const p of preguntasRes.rows) {
      const fid = Number(p.formulario_id);
      const list = preguntasPorForm.get(fid) ?? [];
      let opciones: string[] = [];
      if (Array.isArray(p.opciones)) {
        opciones = p.opciones.map(String);
      } else if (typeof p.opciones === 'string' && p.opciones.trim()) {
        try {
          const parsed = JSON.parse(p.opciones);
          if (Array.isArray(parsed)) opciones = parsed.map(String);
        } catch {
          opciones = [];
        }
      }
      list.push({
        id: String(p.id),
        etiqueta: String(p.label),
        tipo: String(p.tipo),
        opciones,
      });
      preguntasPorForm.set(fid, list);
    }

    const formularios = formsRes.rows.map((f: any) => ({
      id: Number(f.id),
      titulo: String(f.titulo),
      descripcion: f.descripcion ?? '',
      alcance: f.alcance || 'familiar',
      preguntas: preguntasPorForm.get(Number(f.id)) ?? [],
    }));

    return {
      consejos: consejosRes.rows.map((c: any) => ({ id: Number(c.id), nombre: String(c.nombre) })),
      columnasBase: COLUMNAS_BASE,
      catalogos,
      formularios,
    };
  }

  private formatearSexo(raw: any): string {
    const v = String(raw ?? '').trim().toUpperCase();
    if (v === 'M' || v === 'MASCULINO') return 'Masculino';
    if (v === 'F' || v === 'FEMENINO') return 'Femenino';
    return raw ? String(raw) : '---';
  }

  private formatearFecha(raw: any): string {
    if (!raw) return '---';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw);
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = d.getUTCFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  private formatearRespuestaPregunta(valor: any, tipo: string): string {
    if (valor === undefined || valor === null || valor === '') return 'Sin responder';
    if (tipo === 'yes_no') {
      if (valor === true || String(valor).toLowerCase() === 'true' || String(valor).toLowerCase() === 'sí' || String(valor).toLowerCase() === 'si') {
        return 'Sí';
      }
      if (valor === false || String(valor).toLowerCase() === 'false' || String(valor).toLowerCase() === 'no') {
        return 'No';
      }
    }
    if (Array.isArray(valor)) {
      return valor.length > 0 ? valor.join(', ') : 'Sin responder';
    }
    if (tipo === 'date') {
      return this.formatearFecha(valor);
    }
    return String(valor);
  }

  async ejecutarConsulta(
    payload: ConsultaConstructorPayload,
    user: any,
    opts: { exportar?: boolean } = {},
  ) {
    const alcance = await this.alcanceConsejos(user);
    const catalogos = await this.cargarCatalogosActivos();
    const catalogoPorSlug = new Map(catalogos.map((c) => [c.slug, c]));

    const rawFormIds = [
      ...(Array.isArray(payload.formularioIds) ? payload.formularioIds : []),
      ...(payload.formularioId ? [payload.formularioId] : []),
    ];
    const formIdsSolicitados = [...new Set(rawFormIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];

    let formulariosMeta: Array<{ id: number; titulo: string; alcance: string; alias: string }> = [];
    let preguntasForm: Array<{ id: string; formularioId: number; alias: string; etiqueta: string; tipo: string }> = [];

    if (formIdsSolicitados.length > 0) {
      const fRes = await this.db.query(
        `SELECT id, titulo, alcance FROM formularios WHERE id = ANY($1::int[]) AND activo = TRUE ORDER BY id DESC`,
        [formIdsSolicitados],
      );
      formulariosMeta = fRes.rows.map((row: any, idx: number) => ({
        id: Number(row.id),
        titulo: String(row.titulo),
        alcance: String(row.alcance || 'familiar'),
        alias: `rf_${idx}`,
      }));

      if (formulariosMeta.length > 0) {
        const aliasPorFormId = new Map(formulariosMeta.map((f) => [f.id, f.alias]));
        const pRes = await this.db.query(
          `SELECT id, formulario_id, label, tipo
             FROM preguntas
            WHERE formulario_id = ANY($1::int[]) AND activo = TRUE
            ORDER BY formulario_id DESC, orden ASC, id ASC`,
          [formulariosMeta.map((f) => f.id)],
        );
        preguntasForm = pRes.rows.map((p: any) => ({
          id: String(p.id),
          formularioId: Number(p.formulario_id),
          alias: aliasPorFormId.get(Number(p.formulario_id)) || 'rf_0',
          etiqueta: String(p.label),
          tipo: String(p.tipo),
        }));
      }
    }

    const params: any[] = [];
    const where: string[] = ['f.activo = TRUE', 'c.activo = TRUE'];
    const criterios: string[] = [];

    // Alcance de consejos del usuario
    if (alcance !== null) {
      params.push(alcance);
      where.push(`f.consejo_id = ANY($${params.length}::int[])`);
    }

    // Cruce opcional con uno o varios formularios (Modo B por defecto: LEFT JOIN)
    const joinFormularioParts: string[] = [];
    for (const fm of formulariosMeta) {
      params.push(fm.id);
      const fidParam = `$${params.length}`;
      joinFormularioParts.push(`
        LEFT JOIN LATERAL (
          SELECT r.id, r.respuestas, r.completado_en
            FROM asignaciones a
            INNER JOIN respuestas r ON r.asignacion_id = a.id
           WHERE a.formulario_id = ${fidParam}
             AND a.familia_id = f.id
             AND (r.miembro_id = m.id OR r.miembro_id IS NULL)
           ORDER BY (CASE WHEN r.miembro_id = m.id THEN 0 ELSE 1 END), r.completado_en DESC, r.id DESC
           LIMIT 1
        ) ${fm.alias} ON TRUE
      `);
    }
    const joinFormularioSql = joinFormularioParts.join('\n');

    if (formulariosMeta.length > 0) {
      criterios.push(
        formulariosMeta.length === 1
          ? `Formulario: ${formulariosMeta[0].titulo}`
          : `Formularios: ${formulariosMeta.map((f) => f.titulo).join(', ')}`,
      );

      if (payload.soloRespondidos === true) {
        where.push(formulariosMeta.map((f) => `${f.alias}.id IS NOT NULL`).join(' AND '));
        criterios.push('Solo quienes respondieron');
      }
    }

    const pregMap = new Map(preguntasForm.map((p) => [String(p.id), p]));
    const reglas = Array.isArray(payload.reglas) ? payload.reglas : [];

    for (const regla of reglas) {
      const campo = String(regla?.campo ?? '').trim();
      const operador = regla?.operador || 'igual';
      const valor = String(regla?.valor ?? '').trim();
      const valorHasta = String(regla?.valorHasta ?? '').trim();
      if (!campo || !valor) continue;

      if (campo === 'consejo') {
        const cid = Number(valor);
        if (!Number.isInteger(cid) || cid <= 0) continue;
        params.push(cid);
        where.push(operador === 'diferente' ? `f.consejo_id <> $${params.length}` : `f.consejo_id = $${params.length}`);
        const cName = await this.db.query(`SELECT nombre FROM consejos_comunales WHERE id = $1`, [cid]);
        criterios.push(`Consejo ${operador === 'diferente' ? '≠' : '='} ${cName.rows[0]?.nombre || cid}`);
      } else if (campo === 'edad') {
        const num = Number(valor);
        if (Number.isNaN(num)) continue;
        const expr = 'EXTRACT(YEAR FROM AGE(m.fecha_nacimiento))';
        if (operador === 'entre') {
          const numHasta = Number(valorHasta);
          params.push(num);
          where.push(`m.fecha_nacimiento IS NOT NULL AND ${expr} >= $${params.length}`);
          if (!Number.isNaN(numHasta) && valorHasta !== '') {
            params.push(numHasta);
            where.push(`${expr} <= $${params.length}`);
            criterios.push(`Edad entre ${num} y ${numHasta}`);
          } else {
            criterios.push(`Edad ≥ ${num}`);
          }
        } else if (operador === 'mayor_igual') {
          params.push(num);
          where.push(`m.fecha_nacimiento IS NOT NULL AND ${expr} >= $${params.length}`);
          criterios.push(`Edad ≥ ${num}`);
        } else if (operador === 'menor_igual') {
          params.push(num);
          where.push(`m.fecha_nacimiento IS NOT NULL AND ${expr} <= $${params.length}`);
          criterios.push(`Edad ≤ ${num}`);
        } else if (operador === 'diferente') {
          params.push(num);
          where.push(`m.fecha_nacimiento IS NOT NULL AND ${expr} <> $${params.length}`);
          criterios.push(`Edad ≠ ${num}`);
        } else {
          params.push(num);
          where.push(`m.fecha_nacimiento IS NOT NULL AND ${expr} = $${params.length}`);
          criterios.push(`Edad = ${num}`);
        }
      } else if (campo === 'rol_familia') {
        const esJefe = valor.toLowerCase() === 'jefe';
        const cond = esJefe ? 'm.jefe_familia = TRUE' : 'COALESCE(m.jefe_familia, FALSE) = FALSE';
        where.push(operador === 'diferente' ? `NOT (${cond})` : cond);
        criterios.push(`Rol familiar ${operador === 'diferente' ? '≠' : '='} ${esJefe ? 'Jefe' : 'Familiar'}`);
      } else if (campo === 'fecha_nacimiento') {
        if (operador === 'entre' && valorHasta) {
          params.push(valor, valorHasta);
          where.push(`m.fecha_nacimiento BETWEEN $${params.length - 1}::date AND $${params.length}::date`);
          criterios.push(`Fecha nacimiento entre ${valor} y ${valorHasta}`);
        } else if (operador === 'mayor_igual') {
          params.push(valor);
          where.push(`m.fecha_nacimiento >= $${params.length}::date`);
          criterios.push(`Fecha nacimiento ≥ ${valor}`);
        } else if (operador === 'menor_igual') {
          params.push(valor);
          where.push(`m.fecha_nacimiento <= $${params.length}::date`);
          criterios.push(`Fecha nacimiento ≤ ${valor}`);
        } else {
          params.push(valor);
          where.push(`m.fecha_nacimiento = $${params.length}::date`);
          criterios.push(`Fecha nacimiento = ${valor}`);
        }
      } else if (['nombres', 'apellidos', 'cedula', 'telefono', 'email', 'familia', 'direccion'].includes(campo)) {
        const colMap: Record<string, { sql: string; label: string }> = {
          nombres: { sql: 'COALESCE(m.nombre, \'\')', label: 'Nombres' },
          apellidos: { sql: 'COALESCE(m.apellido, \'\')', label: 'Apellidos' },
          cedula: { sql: 'COALESCE(m.cedula, \'\')', label: 'Cédula' },
          telefono: { sql: 'COALESCE(m.telefono, \'\')', label: 'Teléfono' },
          email: { sql: 'COALESCE(m.email, \'\')', label: 'Correo' },
          familia: { sql: 'COALESCE(f.nombre, \'\')', label: 'Familia' },
          direccion: { sql: 'COALESCE(f.direccion, \'\')', label: 'Dirección' },
        };
        const info = colMap[campo];
        if (operador === 'contiene') {
          params.push(`%${valor}%`);
          where.push(`${info.sql} ILIKE $${params.length}`);
          criterios.push(`${info.label} contiene "${valor}"`);
        } else if (operador === 'diferente') {
          params.push(valor);
          where.push(`LOWER(${info.sql}) <> LOWER($${params.length})`);
          criterios.push(`${info.label} ≠ "${valor}"`);
        } else {
          params.push(valor);
          where.push(`LOWER(${info.sql}) = LOWER($${params.length})`);
          criterios.push(`${info.label} = "${valor}"`);
        }
      } else if (campo === 'sexo' || campo === 'cat:sexos') {
        const upper = valor.toUpperCase();
        const esNeg = operador === 'diferente';
        if (upper === 'MASCULINO' || upper === 'M') {
          where.push(esNeg ? `UPPER(COALESCE(m.sexo, '')) NOT IN ('M', 'MASCULINO')` : `UPPER(COALESCE(m.sexo, '')) IN ('M', 'MASCULINO')`);
        } else if (upper === 'FEMENINO' || upper === 'F') {
          where.push(esNeg ? `UPPER(COALESCE(m.sexo, '')) NOT IN ('F', 'FEMENINO')` : `UPPER(COALESCE(m.sexo, '')) IN ('F', 'FEMENINO')`);
        } else {
          params.push(valor);
          where.push(esNeg ? `LOWER(COALESCE(m.sexo, '')) <> LOWER($${params.length})` : `LOWER(COALESCE(m.sexo, '')) = LOWER($${params.length})`);
        }
        criterios.push(`Sexo ${esNeg ? '≠' : '='} ${valor}`);
      } else if (campo.startsWith('cat:')) {
        const slug = campo.slice(4);
        const catMeta = catalogoPorSlug.get(slug);
        if (!catMeta) continue;
        const esNeg = operador === 'diferente';
        if (SLUG_A_COLUMNA_MIEMBRO[slug]) {
          const col = SLUG_A_COLUMNA_MIEMBRO[slug];
          params.push(valor);
          where.push(esNeg ? `LOWER(COALESCE(m.${col}, '')) <> LOWER($${params.length})` : `LOWER(COALESCE(m.${col}, '')) = LOWER($${params.length})`);
        } else {
          params.push(slug, valor);
          where.push(
            esNeg
              ? `LOWER(COALESCE(m.datos_extra->>$${params.length - 1}, '')) <> LOWER($${params.length})`
              : `LOWER(COALESCE(m.datos_extra->>$${params.length - 1}, '')) = LOWER($${params.length})`,
          );
        }
        criterios.push(`${catMeta.nombre} ${esNeg ? '≠' : '='} ${valor}`);
      } else if (campo.startsWith('form:') && formulariosMeta.length > 0) {
        const pregId = campo.slice(5);
        const pMeta = pregMap.get(pregId);
        if (!pMeta) continue;
        const rfAlias = pMeta.alias;
        const esNeg = operador === 'diferente';

        if (pMeta.tipo === 'yes_no') {
          const esSi = valor.toLowerCase() === 'true' || valor.toLowerCase() === 'sí' || valor.toLowerCase() === 'si';
          params.push(pregId);
          const kParam = `$${params.length}`;
          const targetCond = esSi
            ? `LOWER(COALESCE(${rfAlias}.respuestas->>${kParam}, '')) IN ('true', 'sí', 'si')`
            : `LOWER(COALESCE(${rfAlias}.respuestas->>${kParam}, '')) IN ('false', 'no')`;
          where.push(esNeg ? `NOT (${targetCond})` : targetCond);
          criterios.push(`${pMeta.etiqueta} ${esNeg ? '≠' : '='} ${esSi ? 'Sí' : 'No'}`);
        } else if (pMeta.tipo === 'number') {
          const num = Number(valor);
          if (Number.isNaN(num)) continue;
          params.push(pregId);
          const kParam = `$${params.length}`;
          const numExpr = `NULLIF(${rfAlias}.respuestas->>${kParam}, '')::numeric`;
          if (operador === 'entre') {
            const numHasta = Number(valorHasta);
            params.push(num);
            where.push(`${rfAlias}.respuestas->>${kParam} ~ '^-?[0-9]+(\\.[0-9]+)?$' AND ${numExpr} >= $${params.length}`);
            if (!Number.isNaN(numHasta) && valorHasta !== '') {
              params.push(numHasta);
              where.push(`${numExpr} <= $${params.length}`);
              criterios.push(`${pMeta.etiqueta} entre ${num} y ${numHasta}`);
            }
          } else if (operador === 'mayor_igual') {
            params.push(num);
            where.push(`${rfAlias}.respuestas->>${kParam} ~ '^-?[0-9]+(\\.[0-9]+)?$' AND ${numExpr} >= $${params.length}`);
            criterios.push(`${pMeta.etiqueta} ≥ ${num}`);
          } else if (operador === 'menor_igual') {
            params.push(num);
            where.push(`${rfAlias}.respuestas->>${kParam} ~ '^-?[0-9]+(\\.[0-9]+)?$' AND ${numExpr} <= $${params.length}`);
            criterios.push(`${pMeta.etiqueta} ≤ ${num}`);
          } else {
            params.push(num);
            where.push(`${rfAlias}.respuestas->>${kParam} ~ '^-?[0-9]+(\\.[0-9]+)?$' AND ${numExpr} ${esNeg ? '<>' : '='} $${params.length}`);
            criterios.push(`${pMeta.etiqueta} ${esNeg ? '≠' : '='} ${num}`);
          }
        } else if (pMeta.tipo === 'checkbox') {
          params.push(pregId, valor);
          const cond = `(${rfAlias}.respuestas->$${params.length - 1} ? $${params.length} OR LOWER(COALESCE(${rfAlias}.respuestas->>$${params.length - 1}, '')) LIKE LOWER('%' || $${params.length} || '%'))`;
          where.push(esNeg ? `NOT ${cond}` : cond);
          criterios.push(`${pMeta.etiqueta} ${esNeg ? '≠' : '='} ${valor}`);
        } else if (pMeta.tipo === 'select' || pMeta.tipo === 'radio') {
          params.push(pregId, valor);
          where.push(
            esNeg
              ? `LOWER(COALESCE(${rfAlias}.respuestas->>$${params.length - 1}, '')) <> LOWER($${params.length})`
              : `LOWER(COALESCE(${rfAlias}.respuestas->>$${params.length - 1}, '')) = LOWER($${params.length})`,
          );
          criterios.push(`${pMeta.etiqueta} ${esNeg ? '≠' : '='} ${valor}`);
        } else {
          if (operador === 'contiene') {
            params.push(pregId, `%${valor}%`);
            where.push(`COALESCE(${rfAlias}.respuestas->>$${params.length - 1}, '') ILIKE $${params.length}`);
            criterios.push(`${pMeta.etiqueta} contiene "${valor}"`);
          } else {
            params.push(pregId, valor);
            where.push(
              esNeg
                ? `LOWER(COALESCE(${rfAlias}.respuestas->>$${params.length - 1}, '')) <> LOWER($${params.length})`
                : `LOWER(COALESCE(${rfAlias}.respuestas->>$${params.length - 1}, '')) = LOWER($${params.length})`,
            );
            criterios.push(`${pMeta.etiqueta} ${esNeg ? '≠' : '='} "${valor}"`);
          }
        }
      }
    }

    const fromWhereSql = `
      FROM miembros m
      INNER JOIN familias f ON f.id = m.familia_id
      INNER JOIN consejos_comunales c ON c.id = f.consejo_id
      LEFT JOIN LATERAL (
        SELECT TRIM(CONCAT(jm.nombre, ' ', COALESCE(jm.apellido, ''))) AS nombre_jefe
          FROM miembros jm
         WHERE jm.familia_id = f.id AND jm.jefe_familia = TRUE
         ORDER BY jm.id ASC
         LIMIT 1
      ) jefe ON TRUE
      ${joinFormularioSql}
      WHERE ${where.join(' AND ')}
    `;

    const todosRespondidosCond = formulariosMeta.map((f) => `${f.alias}.id IS NOT NULL`).join(' AND ');
    const resumenSql = `
      SELECT COUNT(*)::int AS total_personas,
             COUNT(DISTINCT f.id)::int AS total_familias,
             COUNT(*) FILTER (WHERE UPPER(COALESCE(m.sexo, '')) IN ('M', 'MASCULINO'))::int AS hombres,
             COUNT(*) FILTER (WHERE UPPER(COALESCE(m.sexo, '')) IN ('F', 'FEMENINO'))::int AS mujeres
             ${formulariosMeta.length > 0 ? `, COUNT(*) FILTER (WHERE ${todosRespondidosCond})::int AS respondidos, COUNT(*) FILTER (WHERE NOT (${todosRespondidosCond}))::int AS sin_responder` : ''}
      ${fromWhereSql}
    `;

    const resumenRes = await this.db.query(resumenSql, params);
    const rRow = resumenRes.rows[0] || {};
    const total = Number(rRow.total_personas ?? 0);

    const page = opts.exportar ? 1 : Math.max(1, Number(payload.page || 1));
    const limit = opts.exportar ? 5000 : Math.min(100, Math.max(1, Number(payload.limit || 25)));
    const offset = (page - 1) * limit;

    const selectFormsCols = formulariosMeta
      .map((fm) => `, ${fm.alias}.id AS respuesta_id_${fm.alias}, ${fm.alias}.respuestas AS respuestas_form_${fm.alias}`)
      .join('');

    const dataParams = [...params, limit, offset];
    const dataSql = `
      SELECT m.id,
             m.nombre,
             m.apellido,
             m.cedula,
             m.sexo,
             m.fecha_nacimiento,
             CASE WHEN m.fecha_nacimiento IS NOT NULL
                  THEN EXTRACT(YEAR FROM AGE(m.fecha_nacimiento))::int
                  ELSE NULL END AS edad,
             m.telefono,
             m.email,
             m.jefe_familia,
             m.parentesco,
             m.estado_civil,
             m.nivel_educativo,
             m.ocupacion,
             m.datos_extra,
             f.nombre AS familia_nombre,
             f.direccion AS familia_direccion,
             c.nombre AS consejo_nombre,
             jefe.nombre_jefe AS representante
             ${selectFormsCols}
      ${fromWhereSql}
      ORDER BY c.nombre ASC, f.nombre ASC, m.jefe_familia DESC, m.nombre ASC
      LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}
    `;

    const rowsRes = await this.db.query(dataSql, dataParams);

    const columnasDisponibles = new Map<string, { key: string; label: string }>();
    for (const col of COLUMNAS_BASE) {
      columnasDisponibles.set(col.clave, { key: col.clave, label: col.titulo });
    }
    for (const cat of catalogos) {
      if (cat.slug === 'sexos') continue;
      columnasDisponibles.set(`cat:${cat.slug}`, { key: `cat:${cat.slug}`, label: cat.nombre });
    }
    for (const preg of preguntasForm) {
      columnasDisponibles.set(`form:${preg.id}`, { key: `form:${preg.id}`, label: preg.etiqueta });
    }

    const solicitadas = Array.isArray(payload.columnas) && payload.columnas.length > 0
      ? payload.columnas
      : [
          ...COLUMNAS_BASE.filter((c) => c.defecto).map((c) => c.clave),
          ...preguntasForm.map((p) => `form:${p.id}`),
        ];

    const columnasResueltas = solicitadas
      .map((k) => columnasDisponibles.get(k))
      .filter((c): c is { key: string; label: string } => Boolean(c));

    const columnasFinales =
      columnasResueltas.length > 0
        ? columnasResueltas
        : COLUMNAS_BASE.filter((c) => c.defecto).map((c) => ({ key: c.clave, label: c.titulo }));

    const filas = rowsRes.rows.map((row: any) => {
      const datosExtra = row.datos_extra && typeof row.datos_extra === 'object' ? row.datos_extra : {};
      const obj: Record<string, any> = {};

      for (const col of columnasFinales) {
        if (col.key === 'nombres') obj[col.key] = row.nombre || '---';
        else if (col.key === 'apellidos') obj[col.key] = row.apellido || '---';
        else if (col.key === 'cedula') obj[col.key] = row.cedula || '---';
        else if (col.key === 'sexo') obj[col.key] = this.formatearSexo(row.sexo);
        else if (col.key === 'edad') obj[col.key] = row.edad !== null && row.edad !== undefined ? `${row.edad} años` : '---';
        else if (col.key === 'fecha_nacimiento') obj[col.key] = this.formatearFecha(row.fecha_nacimiento);
        else if (col.key === 'telefono') obj[col.key] = row.telefono || '---';
        else if (col.key === 'email') obj[col.key] = row.email || '---';
        else if (col.key === 'rol_familia') obj[col.key] = row.jefe_familia ? 'Jefe' : 'Familiar';
        else if (col.key === 'familia') obj[col.key] = row.familia_nombre || '---';
        else if (col.key === 'representante') obj[col.key] = row.representante || 'Sin jefe registrado';
        else if (col.key === 'direccion') obj[col.key] = row.familia_direccion || '---';
        else if (col.key === 'consejo') obj[col.key] = row.consejo_nombre || '---';
        else if (col.key.startsWith('cat:')) {
          const slug = col.key.slice(4);
          const baseCol = SLUG_A_COLUMNA_MIEMBRO[slug];
          const val = baseCol ? row[baseCol] : datosExtra[slug];
          obj[col.key] = val ? String(val) : '---';
        } else if (col.key.startsWith('form:')) {
          const pid = col.key.slice(5);
          const pMeta = pregMap.get(pid);
          const rfAlias = pMeta?.alias || 'rf_0';
          const respId = row[`respuesta_id_${rfAlias}`];
          const respForm = row[`respuestas_form_${rfAlias}`];
          if (!respId || !respForm || typeof respForm !== 'object') {
            obj[col.key] = 'Sin responder';
          } else {
            obj[col.key] = this.formatearRespuestaPregunta(respForm[pid], pMeta?.tipo || 'text');
          }
        }
      }
      return obj;
    });

    const resumen = {
      totalPersonas: total,
      totalFamilias: Number(rRow.total_familias ?? 0),
      hombres: Number(rRow.hombres ?? 0),
      mujeres: Number(rRow.mujeres ?? 0),
      ...(formulariosMeta.length > 0
        ? {
            respondidos: Number(rRow.respondidos ?? 0),
            sinResponder: Number(rRow.sin_responder ?? 0),
          }
        : {}),
    };

    const tituloExport = String(payload.titulo || '').trim() || 'Reporte Personalizado de Comunidad';

    return {
      slug: 'reporte-personalizado',
      label: tituloExport,
      descripcion: String(payload.institucion || '').trim(),
      columnas: columnasFinales,
      filas,
      criterios,
      resumen,
      pagination: { page, limit, total },
    };
  }

  // ── Plantillas guardadas ────────────────────────────────────────────────

  async listarPlantillas() {
    const res = await this.db.query(
      `SELECT p.id, p.nombre, p.descripcion, p.titulo_export AS "tituloExport",
              p.institucion, p.configuracion, p.creado_por AS "creadoPor",
              u.nombre AS "creadoPorNombre", p.created_at, p.updated_at
         FROM reportes_plantillas p
         LEFT JOIN usuarios u ON u.id = p.creado_por
        WHERE p.activo = TRUE
        ORDER BY p.updated_at DESC, p.id DESC`,
    );
    return res.rows;
  }

  async crearPlantilla(body: any, req: any) {
    const nombre = String(body?.nombre ?? '').trim();
    if (!nombre) {
      throw new HttpException(
        { success: false, message: 'El nombre de la plantilla es obligatorio.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const descripcion = String(body?.descripcion ?? '').trim() || null;
    const tituloExport = String(body?.tituloExport ?? '').trim() || null;
    const institucion = String(body?.institucion ?? '').trim() || null;
    const configuracion = body?.configuracion && typeof body.configuracion === 'object' ? body.configuracion : {};

    const res = await this.db.query(
      `INSERT INTO reportes_plantillas (nombre, descripcion, titulo_export, institucion, configuracion, creado_por)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)
       RETURNING id, nombre, descripcion, titulo_export AS "tituloExport", institucion, configuracion, created_at, updated_at`,
      [nombre, descripcion, tituloExport, institucion, JSON.stringify(configuracion), req.user?.id ?? null],
    );

    await this.audit.registrar({
      accion: 'CREAR',
      entidad: 'REPORTE_PLANTILLA',
      entidadId: res.rows[0].id,
      detalle: { nombre },
      req,
    });

    return res.rows[0];
  }

  async actualizarPlantilla(rawId: string, body: any, req: any) {
    const id = parseInt(rawId, 10);
    if (!Number.isInteger(id) || id <= 0) {
      throw new HttpException({ success: false, message: 'ID inválido.' }, HttpStatus.BAD_REQUEST);
    }
    const nombre = String(body?.nombre ?? '').trim();
    if (!nombre) {
      throw new HttpException(
        { success: false, message: 'El nombre de la plantilla es obligatorio.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const descripcion = String(body?.descripcion ?? '').trim() || null;
    const tituloExport = String(body?.tituloExport ?? '').trim() || null;
    const institucion = String(body?.institucion ?? '').trim() || null;
    const configuracion = body?.configuracion && typeof body.configuracion === 'object' ? body.configuracion : {};

    const res = await this.db.query(
      `UPDATE reportes_plantillas
          SET nombre = $1,
              descripcion = $2,
              titulo_export = $3,
              institucion = $4,
              configuracion = $5::jsonb,
              updated_at = CURRENT_TIMESTAMP
        WHERE id = $6 AND activo = TRUE
        RETURNING id, nombre, descripcion, titulo_export AS "tituloExport", institucion, configuracion, created_at, updated_at`,
      [nombre, descripcion, tituloExport, institucion, JSON.stringify(configuracion), id],
    );
    if (res.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Plantilla no encontrada.' }, HttpStatus.NOT_FOUND);
    }

    await this.audit.registrar({
      accion: 'MODIFICAR',
      entidad: 'REPORTE_PLANTILLA',
      entidadId: id,
      detalle: { nombre },
      req,
    });

    return res.rows[0];
  }

  async eliminarPlantilla(rawId: string, req: any) {
    const id = parseInt(rawId, 10);
    if (!Number.isInteger(id) || id <= 0) {
      throw new HttpException({ success: false, message: 'ID inválido.' }, HttpStatus.BAD_REQUEST);
    }
    const res = await this.db.query(
      `UPDATE reportes_plantillas SET activo = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND activo = TRUE RETURNING id, nombre`,
      [id],
    );
    if (res.rows.length === 0) {
      throw new HttpException({ success: false, message: 'Plantilla no encontrada.' }, HttpStatus.NOT_FOUND);
    }

    await this.audit.registrar({
      accion: 'ELIMINAR',
      entidad: 'REPORTE_PLANTILLA',
      entidadId: id,
      detalle: { nombre: res.rows[0].nombre },
      req,
    });

    return { deleted: true };
  }
}
