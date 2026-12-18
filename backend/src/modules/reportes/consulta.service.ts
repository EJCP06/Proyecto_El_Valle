import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';
import { AlcanceService, esAdmin } from '../../common/auth/alcance.service';
import { POR_SLUG } from './consulta.catalog';

const LIMITE_PAGINA = 500;

function errorConsulta(message: string, status = 400, code = 'INVALID_QUERY'): never {
  throw new HttpException({ success: false, code, message }, status);
}

function leerTexto(valor: any): string | null {
  if (valor === undefined || valor === null) return null;
  const texto = String(valor).trim();
  return texto === '' ? null : texto;
}

function leerEntero(valor: any, campo: string, opciones: { min?: number | null; max?: number | null } = {}): number | null {
  const texto = leerTexto(valor);
  if (texto === null) return null;
  const numero = Number(texto);
  if (!Number.isInteger(numero)) {
    errorConsulta(`El filtro "${campo}" debe ser un número entero`);
  }
  if (opciones.min !== null && opciones.min !== undefined && numero < opciones.min) {
    errorConsulta(`El filtro "${campo}" no puede ser menor que ${opciones.min}`);
  }
  if (opciones.max !== null && opciones.max !== undefined && numero > opciones.max) {
    errorConsulta(`El filtro "${campo}" no puede ser mayor que ${opciones.max}`);
  }
  return numero;
}

function leerBooleano(valor: any): boolean | null {
  const texto = leerTexto(valor);
  if (texto === null) return null;
  return ['true', '1', 'si', 'sí', 'yes'].includes(texto.toLowerCase());
}

function prepararValor(defFiltro: any, valor: any): any {
  switch (defFiltro.tipo) {
    case 'entero':
      return leerEntero(valor, defFiltro.label, { min: 0, max: 150 });
    case 'booleano':
      return leerBooleano(valor);
    case 'texto':
    default: {
      const texto = leerTexto(valor);
      if (texto === null) return null;
      if (defFiltro.key === 'busqueda') {
        return `%${texto.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      }
      return texto;
    }
  }
}

@Injectable()
export class ConsultaService {
  constructor(
    private readonly db: DatabaseService,
    private readonly alcance: AlcanceService,
  ) {}

  private slugValido(slug: string) {
    const definicion = Object.prototype.hasOwnProperty.call(POR_SLUG, slug)
      ? (POR_SLUG as any)[slug]
      : null;
    if (!definicion) {
      errorConsulta(`La consulta "${slug}" no existe`, 404, 'QUERY_NOT_FOUND');
    }
    return definicion;
  }

  private construirWhere(definicion: any, filtros: any, alcance: any) {
    const params: any[] = [];
    const condiciones: string[] = [];

    for (const defFiltro of definicion.filtros) {
      const valor = prepararValor(defFiltro, filtros?.[defFiltro.key]);
      if (valor === null) continue;
      // Los filtros booleanos sin marcador `$__` son toggles ("Solo jefes", "Solo activos"):
      // solo aplican cuando se envían como true.
      if (defFiltro.tipo === 'booleano' && valor === false && !defFiltro.expr.includes('$__')) {
        continue;
      }
      const expr = defFiltro.expr.replace(/\$__/g, () => {
        const indice = params.length + 1;
        params.push(valor);
        return `$${indice}`;
      });
      condiciones.push(`(${expr})`);
    }

    const plantilla = definicion.scopeExpr || 'base.consejid = ANY(%s::int[])';
    const alcanceSql = this.alcance.filtroConsejo(params, alcance, plantilla);
    if (alcanceSql) condiciones.push(`(${alcanceSql})`);

    return {
      params,
      whereSql: condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '',
    };
  }

  private async datosSensiblesPermitidos(): Promise<boolean> {
    try {
      const res = await this.db.query(
        "SELECT valor FROM configuracion WHERE clave = 'MOSTRAR_DATOS_SENSIBLES_EN_REPORTES'",
      );
      const valor = res.rows[0]?.valor ?? 'true';
      return String(valor).toLowerCase() === 'true';
    } catch {
      return true;
    }
  }

  private resolverColumnas(definicion: any, pedidas: string[], permitirSensibles: boolean): any[] {
    const disponibles = permitirSensibles
      ? definicion.columnas
      : definicion.columnas.filter((c: any) => !c.sensible);

    const validas = pedidas.map((key) => disponibles.find((c: any) => c.key === key)).filter(Boolean);
    if (validas.length > 0) return validas;

    return definicion.columnasPorDefecto
      .map((key: string) => definicion.columnas.find((c: any) => c.key === key))
      .filter(Boolean);
  }

  private envolver(definicion: any): string {
    return `WITH base AS (${definicion.baseSql})`;
  }

  private agregarWhere(agregadoSql: string, whereSql: string): string {
    return agregadoSql.replace('%WHERE%', whereSql || '');
  }

  private seleccionar(columnas: any[]): string {
    if (columnas.length === 0) return '*';
    return columnas.map((c) => `${c.sql} AS "${c.key}"`).join(', ');
  }

  async listarConsultas() {
    const permitirSensibles = await this.datosSensiblesPermitidos();
    const filtroConsejo = {
      key: 'consejoId',
      label: 'Consejo Comunal',
      tipo: 'entero',
      universal: true,
    };

    return Object.values(POR_SLUG as Record<string, any>).map((definicion) => ({
      slug: definicion.slug,
      label: definicion.label,
      descripcion: definicion.descripcion,
      tipo: definicion.tipo,
      franjas: definicion.franjas || null,
      filtros: [
        filtroConsejo,
        ...definicion.filtros.map((f: any) => ({
          key: f.key,
          label: f.label,
          tipo: f.tipo,
          catalogo: f.catalogo || null,
          opciones: f.opciones || null,
        })),
      ],
      columnas: definicion.columnas
        .filter((c: any) => permitirSensibles || !c.sensible)
        .map((c: any) => ({ key: c.key, label: c.label, sensible: Boolean(c.sensible) })),
      columnasPorDefecto: definicion.columnasPorDefecto.filter(
        (key: string) =>
          permitirSensibles || !definicion.columnas.find((c: any) => c.key === key)?.sensible,
      ),
    }));
  }

  async ejecutar(slug: string, opciones: any) {
    const definicion = this.slugValido(slug);
    const usuario = opciones.usuario;
    const admin = esAdmin(usuario?.rol);

    const alcance = await this.alcance.resolverAlcance(usuario, opciones.filtros?.consejoId);
    const { params, whereSql } = this.construirWhere(definicion, opciones.filtros, alcance);
    const permitirSensibles = await this.datosSensiblesPermitidos();
    const columnas = this.resolverColumnas(
      definicion,
      Array.isArray(opciones.columnas) ? opciones.columnas : [],
      permitirSensibles,
    );
    const envoltura = this.envolver(definicion);

    let totales = null;
    if (definicion.totalesSql) {
      const res = await this.db.query(
        `${envoltura} ${this.agregarWhere(definicion.totalesSql, whereSql)}`,
        params,
      );
      totales = res.rows[0] || null;
    }

    let filas: any[] = [];
    let paginacion: any = null;
    if (definicion.columnas.length > 0) {
      const limit = Math.min(
        Math.max(leerEntero(opciones.limit, 'limit', { min: 1, max: LIMITE_PAGINA }) || 50, 1),
        LIMITE_PAGINA,
      );
      const page = Math.max(leerEntero(opciones.page, 'page', { min: 1 }) || 1, 1);
      const offset = (page - 1) * limit;

      const detalle = await this.db.query(
        `${envoltura} SELECT ${this.seleccionar(columnas)} FROM base ${whereSql}
         ORDER BY ${definicion.ordenPorDefecto}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      );
      filas = detalle.rows;
      paginacion = { page, limit, offset };
    }

    let resumen: any[] = [];
    if (definicion.resumenSql) {
      const res = await this.db.query(
        `${envoltura} ${this.agregarWhere(definicion.resumenSql, whereSql)}`,
        params,
      );
      resumen = res.rows;
    }

    return {
      slug: definicion.slug,
      label: definicion.label,
      descripcion: definicion.descripcion,
      tipo: definicion.tipo,
      franjas: definicion.franjas || null,
      filtros: opciones.filtros || {},
      alcance: {
        esAdmin: admin,
        consejoId: alcance.consejoId,
        consejosVisibles: alcance.consejoIds,
      },
      columnas: columnas.map((c) => ({ key: c.key, label: c.label })),
      filas,
      resumen,
      totales,
      paginacion,
    };
  }

  async ejecutarParaExportar(slug: string, opciones: any) {
    const definicion = this.slugValido(slug);
    const alcance = await this.alcance.resolverAlcance(opciones.usuario, opciones.filtros?.consejoId);
    const { params, whereSql } = this.construirWhere(definicion, opciones.filtros, alcance);
    const permitirSensibles = await this.datosSensiblesPermitidos();
    const columnas = this.resolverColumnas(
      definicion,
      Array.isArray(opciones.columnas) ? opciones.columnas : [],
      permitirSensibles,
    );
    const envoltura = this.envolver(definicion);

    let filas: any[] = [];
    if (definicion.columnas.length > 0) {
      const res = await this.db.query(
        `${envoltura} SELECT ${this.seleccionar(columnas)} FROM base ${whereSql}
         ORDER BY ${definicion.ordenPorDefecto}
         LIMIT 50000`,
        params,
      );
      filas = res.rows;
    }

    let resumen: any[] = [];
    if (definicion.resumenSql) {
      const res = await this.db.query(
        `${envoltura} ${this.agregarWhere(definicion.resumenSql, whereSql)}`,
        params,
      );
      resumen = res.rows;
    }

    return {
      slug: definicion.slug,
      label: definicion.label,
      descripcion: definicion.descripcion,
      columnas: columnas.map((c) => ({ key: c.key, label: c.label })),
      filas,
      resumen,
      criterios: this.describirCriterios(definicion, opciones.filtros, alcance),
    };
  }

  private describirCriterios(definicion: any, filtros: any, alcance: any): string[] {
    const partes: string[] = [];
    for (const defFiltro of definicion.filtros) {
      const valor = filtros?.[defFiltro.key];
      if (valor === undefined || valor === null || valor === '') continue;
      if (defFiltro.key === 'busqueda') {
        partes.push(`Búsqueda: "${valor}"`);
        continue;
      }
      if (defFiltro.key === 'soloJefeFamilia') {
        partes.push('Solo jefes de familia');
        continue;
      }
      if (defFiltro.key === 'edadMin') {
        partes.push(`Desde ${valor} años`);
        continue;
      }
      if (defFiltro.key === 'edadMax') {
        partes.push(`Hasta ${valor} años`);
        continue;
      }
      partes.push(`${defFiltro.label}: ${valor}`);
    }
    if (alcance.consejoId !== null) {
      partes.push('Consejo: un único consejo seleccionado');
    }
    return partes;
  }
}
