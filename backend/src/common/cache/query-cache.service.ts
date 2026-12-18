import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { RedisService } from './redis.service';

export interface QueryCacheStats {
  enabled: boolean;
  hits: number;
  misses: number;
  deduplicated: number;
  writes: number;
  invalidations: number;
  hitRate: number;
}

/**
 * Tablas efímeras o de seguridad que no deben cachearse en el caché genérico de
 * consultas SQL (ya tienen su propio manejo en Redis o dependen de NOW()).
 */
const TABLAS_SIN_CACHE = new Set([
  'sesiones_usuario',
  'recuperacion_clave',
  'telegram_pending_links',
  'ip_intentos',
  'usuarios',
  'preguntas_seguridad',
]);

/**
 * Palabras clave/funciones SQL que pueden aparecer después de FROM/JOIN pero
 * no son nombres de tablas reales.
 */
const NO_SON_TABLAS = new Set([
  'lateral',
  'unnest',
  'generate_series',
  'values',
  'json_each',
  'json_each_text',
  'jsonb_each',
  'jsonb_each_text',
  'json_array_elements',
  'json_array_elements_text',
  'jsonb_array_elements',
  'jsonb_array_elements_text',
  'json_to_recordset',
  'jsonb_to_recordset',
  'pg_catalog',
  'information_schema',
]);

/**
 * Relaciones ON DELETE CASCADE del esquema (db/init.sql y migraciones).
 * Al eliminar en una tabla padre, PostgreSQL borra filas en las hijas,
 * por lo que también debemos invalidar el caché de esas tablas.
 */
const CASCADAS_DELETE: Record<string, string[]> = {
  consejos_comunales: ['usuarios_consejos', 'familias', 'miembros', 'asignaciones', 'respuestas'],
  familias: ['miembros', 'asignaciones', 'respuestas'],
  miembros: ['respuestas'],
  formularios: ['preguntas', 'asignaciones', 'respuestas'],
  asignaciones: ['respuestas'],
  usuarios: ['usuarios_consejos', 'usuarios_permisos', 'sesiones_usuario', 'preguntas_seguridad', 'recuperacion_clave'],
  permisos: ['usuarios_permisos'],
};

/**
 * Caché de consultas SQL sobre Redis (patrón cache-aside).
 *
 * - Si Redis está disponible y el dato está cacheado, se devuelve sin tocar PostgreSQL.
 * - Si no, se consulta PostgreSQL (usando el pool con cola) y se guarda en Redis con TTL.
 * - Redis opcional: si no está disponible, todo funciona contra PostgreSQL directamente.
 * - Invalidación selectiva por tabla: al cachear una lectura (SELECT o CTE WITH...SELECT)
 *   se indexa la clave bajo cada tabla real detectada. Al escribir (INSERT/UPDATE/DELETE)
 *   se invalidan solo las claves de las tablas afectadas (y sus cascadas en DELETE).
 */
@Injectable()
export class QueryCacheService {
  private readonly logger = new Logger(QueryCacheService.name);

  private hits = 0;
  private misses = 0;
  private deduplicated = 0;
  private writes = 0;
  private invalidations = 0;

  constructor(private readonly redis: RedisService) {}

  /**
   * Elimina comentarios SQL y literales de texto para analizar estructura SQL
   * sin falsos positivos.
   */
  private limpiarSql(text: string): string {
    return text
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/--[^\n]*/g, ' ')
      .replace(/'(?:''|[^'])*'/g, "''");
  }

  /**
   * Determina si la sentencia es de control de transacción o sesión
   * (no modifica tablas ni debe invalidar caché).
   */
  esControlTransaccion(text: string): boolean {
    const limpio = this.limpiarSql(text).trim();
    return /^(?:BEGIN|START\s+TRANSACTION|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE\s+SAVEPOINT|SET\s+)/i.test(
      limpio,
    );
  }

  /**
   * Determina si la sentencia SQL es de solo lectura (SELECT o CTE WITH ... SELECT
   * sin escrituras ni bloqueos FOR UPDATE/SHARE).
   */
  esLectura(text: string): boolean {
    const limpio = this.limpiarSql(text).trim();
    if (/\bFOR\s+(?:UPDATE|NO\s+KEY\s+UPDATE|SHARE|KEY\s+SHARE)\b/i.test(limpio)) {
      return false;
    }
    if (/^SELECT\b/i.test(limpio)) {
      return true;
    }
    if (/^WITH\b/i.test(limpio)) {
      const tieneEscritura = /\b(?:INSERT\s+INTO|UPDATE\s+|DELETE\s+FROM|TRUNCATE\b|DROP\b|ALTER\b|CREATE\b)/i.test(
        limpio,
      );
      return !tieneEscritura && /\bSELECT\b/i.test(limpio);
    }
    return false;
  }

  /**
   * Determina si una consulta de lectura es segura para cachear en Redis.
   */
  esCacheable(text: string): boolean {
    if (!this.esLectura(text)) return false;
    const limpio = this.limpiarSql(text);
    // Evitar cachear consultas con funciones no deterministas o de secuencias
    if (/\b(?:RANDOM|NEXTVAL|SETVAL|CURRVAL)\s*\(/i.test(limpio)) {
      return false;
    }
    const tablas = this.extraerTablas(text);
    if (tablas.length === 0) return false;
    for (const tabla of tablas) {
      if (TABLAS_SIN_CACHE.has(tabla)) return false;
    }
    return true;
  }

  /**
   * Genera una clave estable para una consulta (hash de SQL normalizado + parámetros).
   */
  claveConsulta(text: string, params?: any[]): string {
    const sqlNormalizado = text.trim().replace(/\s+/g, ' ');
    const payload = JSON.stringify({ text: sqlNormalizado, params: params ?? [] });
    const hash = createHash('sha256').update(payload).digest('hex').slice(0, 32);
    return `ev:qc:${hash}`;
  }

  /**
   * Extrae los alias definidos en cláusulas CTE (`WITH nombre AS (`) para no
   * confundirlos con nombres de tablas reales.
   */
  private extraerAliasCte(limpio: string): Set<string> {
    const aliases = new Set<string>();
    const cteRegex = /\b(?:WITH(?:\s+RECURSIVE)?|,)\s*"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*(?:\([^)]*\))?\s+AS\s*\(/gi;
    let match: RegExpExecArray | null;
    while ((match = cteRegex.exec(limpio)) !== null) {
      if (match[1]) aliases.add(match[1].toLowerCase());
    }
    return aliases;
  }

  /**
   * Extrae todos los nombres de tabla reales mencionados en una sentencia SQL
   * (lecturas o escrituras). Ignora `EXTRACT(... FROM col)`, alias CTE y funciones.
   */
  extraerTablas(text: string): string[] {
    const limpio = this.limpiarSql(text)
      .replace(/\b(?:EXTRACT|TRIM|SUBSTRING)\s*\([^)]*\bFROM\b[^)]*\)/gi, ' ');
    const aliasesCte = this.extraerAliasCte(limpio);

    const tablas = new Set<string>();
    const regex =
      /\b(?:FROM|JOIN|INSERT\s+INTO|UPDATE(?:\s+ONLY)?|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:ONLY\s+)?(?:"?[a-zA-Z_][a-zA-Z0-9_]*"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(limpio)) !== null) {
      const tabla = match[1]?.toLowerCase();
      if (tabla && !aliasesCte.has(tabla) && !NO_SON_TABLAS.has(tabla)) {
        tablas.add(tabla);
      }
    }
    return Array.from(tablas);
  }

  /**
   * Extrae solo las tablas modificadas por una sentencia de escritura
   * (INSERT / UPDATE / DELETE / TRUNCATE), expandiendo dependencias ON DELETE CASCADE
   * cuando corresponde.
   */
  extraerTablasEscritura(text: string): string[] {
    const limpio = this.limpiarSql(text);
    const tablas = new Set<string>();
    const regex =
      /\b(INSERT\s+INTO|UPDATE(?:\s+ONLY)?|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:"?[a-zA-Z_][a-zA-Z0-9_]*"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(limpio)) !== null) {
      const verbo = match[1]?.toUpperCase() ?? '';
      const tabla = match[2]?.toLowerCase();
      if (!tabla) continue;
      tablas.add(tabla);
      if (verbo.startsWith('DELETE') || verbo.startsWith('TRUNCATE')) {
        const hijas = CASCADAS_DELETE[tabla];
        if (hijas) {
          for (const hija of hijas) tablas.add(hija);
        }
      }
    }
    return Array.from(tablas);
  }

  /**
   * Obtiene un resultado cacheado. Devuelve null si no está o Redis no está activo.
   */
  async obtener<T>(text: string, params?: any[]): Promise<T | null> {
    if (!this.redis.habilitado) return null;
    try {
      const clave = this.claveConsulta(text, params);
      const valor = await this.redis.get<T>(clave);
      if (valor === null) {
        this.misses += 1;
        return null;
      }
      this.hits += 1;
      return valor;
    } catch {
      return null;
    }
  }

  registrarDeduplicado(): void {
    this.deduplicated += 1;
  }

  /**
   * Guarda un resultado en Redis con TTL e indexa la clave bajo las tablas detectadas
   * para permitir invalidación selectiva después.
   */
  async guardar<T>(text: string, params: any[] | undefined, valor: T, ttlSeconds: number): Promise<void> {
    if (!this.redis.habilitado) return;
    try {
      const clave = this.claveConsulta(text, params);
      await this.redis.set(clave, valor, ttlSeconds);
      this.writes += 1;

      const tablas = this.extraerTablas(text);
      if (tablas.length > 0) {
        const client = this.redis.getRedis();
        if (client && this.redis.habilitado) {
          const idxTtl = Math.max(ttlSeconds + 120, 300);
          const multi = client.multi();
          for (const tabla of tablas) {
            multi.sadd(`ev:qc:idx:${tabla}`, clave);
            multi.expire(`ev:qc:idx:${tabla}`, idxTtl);
          }
          await multi.exec();
        }
      }
    } catch {
      /* Redis opcional, falla en silencio */
    }
  }

  /**
   * Invalida todas las claves cacheadas que tocan una tabla específica.
   */
  async invalidarTabla(tabla: string): Promise<void> {
    if (!this.redis.habilitado) return;
    const client = this.redis.getRedis();
    if (!client) return;
    try {
      const idxKey = `ev:qc:idx:${tabla.toLowerCase()}`;
      const claves = await client.smembers(idxKey);
      if (claves.length > 0) {
        await client.del(...claves);
        this.invalidations += claves.length;
      }
      await client.del(idxKey);
      if (claves.length > 0) {
        this.logger.debug(`Caché invalidado para tabla: ${tabla} (${claves.length} claves)`);
      }
    } catch {
      /* ignorar */
    }
  }

  /**
   * Invalida múltiples tablas a la vez.
   */
  async invalidarTablas(tablas: string[]): Promise<void> {
    if (!tablas || tablas.length === 0) return;
    const unicas = Array.from(new Set(tablas.map((t) => t.toLowerCase())));
    for (const t of unicas) {
      await this.invalidarTabla(t);
    }
  }

  /**
   * Invalida TODO el caché de consultas (ej. tras restaurar un respaldo o DDL).
   */
  async invalidarTodo(): Promise<void> {
    if (!this.redis.habilitado) return;
    try {
      const borradas = await this.redis.delByPattern('ev:qc:*');
      this.invalidations += borradas;
    } catch {
      /* ignorar */
    }
  }

  stats(): QueryCacheStats {
    const total = this.hits + this.misses;
    return {
      enabled: this.redis.habilitado,
      hits: this.hits,
      misses: this.misses,
      deduplicated: this.deduplicated,
      writes: this.writes,
      invalidations: this.invalidations,
      hitRate: total > 0 ? Number(((this.hits / total) * 100).toFixed(2)) : 0,
    };
  }
}
