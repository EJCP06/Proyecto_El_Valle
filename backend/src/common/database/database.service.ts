import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, PoolClient, QueryResult } from 'pg';
import { QueryCacheService } from '../cache/query-cache.service';

function enteroPositivo(raw: string | undefined, fallback: number, permitirCero = false): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const piso = Math.floor(n);
  if (permitirCero ? piso < 0 : piso <= 0) return fallback;
  return piso;
}

export interface DbPoolStats {
  total: number;
  idle: number;
  active: number;
  waiting: number;
  min: number;
  max: number;
  connectionTimeoutMillis: number;
}

export interface QueryOptions {
  cache?: boolean;
  ttlSeconds?: number;
  invalidarCache?: boolean;
}

@Injectable()
export class DatabaseService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  readonly pool: Pool;
  readonly min: number;
  readonly max: number;
  readonly connectionTimeoutMillis: number;

  /**
   * Deduplicación de lecturas concurrentes (single-flight): si varias peticiones
   * piden exactamente la misma consulta no cacheada a la vez, solo una ocupa una
   * conexión de PostgreSQL y las demás esperan su resultado.
   */
  private readonly enVuelo = new Map<string, Promise<QueryResult<any>>>();

  constructor(
    private readonly config: ConfigService,
    private readonly queryCache: QueryCacheService,
  ) {
    this.max = enteroPositivo(config.get<string>('DB_POOL_MAX'), 20);
    this.min = Math.min(enteroPositivo(config.get<string>('DB_POOL_MIN'), 2, true), this.max);
    const idleTimeoutMillis = enteroPositivo(config.get<string>('DB_POOL_IDLE_TIMEOUT_MS'), 30000, true);
    this.connectionTimeoutMillis = enteroPositivo(
      config.get<string>('DB_POOL_CONNECTION_TIMEOUT_MS'),
      15000,
    );
    const statementTimeout = enteroPositivo(config.get<string>('DB_STATEMENT_TIMEOUT_MS'), 15000, true);

    // pg.Pool gestiona el pool de conexiones (hasta `max`) y una cola FIFO interna
    // (`waitingCount`): cuando todas las conexiones están ocupadas, las nuevas consultas
    // entran en cola y se ejecutan en orden tan pronto como se libera una conexión.
    this.pool = new Pool({
      connectionString: config.get<string>('DATABASE_URL'),
      max: this.max,
      idleTimeoutMillis,
      connectionTimeoutMillis: this.connectionTimeoutMillis,
      statement_timeout: statementTimeout,
      application_name: 'el-valle-backend',
    } as any);

    this.pool.on('error', (err) => {
      this.logger.error(`Error en conexión inactiva del pool PostgreSQL: ${err?.message ?? err}`);
    });
  }

  /**
   * Ejecuta una consulta SQL con caché-aside automático sobre Redis + pool con cola FIFO:
   * - Lecturas (SELECT y CTE WITH...SELECT): primero busca en Redis; si está, responde
   *   sin tocar PostgreSQL. Si no está, consulta PostgreSQL usando una conexión del pool
   *   (o haciendo cola si todas están ocupadas) y guarda el resultado en Redis.
   * - Escrituras (INSERT/UPDATE/DELETE/TRUNCATE): ejecuta en PostgreSQL e invalida
   *   selectivamente el caché solo de las tablas afectadas (y sus cascadas en DELETE).
   */
  async query<T = any>(
    text: string,
    params?: any[],
    { cache = true, ttlSeconds = 60, invalidarCache = true }: QueryOptions = {},
  ): Promise<QueryResult<T>> {
    const esLectura = this.queryCache.esLectura(text);
    const puedeCachear = esLectura && cache && this.queryCache.esCacheable(text);

    if (puedeCachear) {
      const cacheado = await this.queryCache.obtener<QueryResult<T>>(text, params);
      if (cacheado) {
        return cacheado;
      }

      const clave = this.queryCache.claveConsulta(text, params);
      const existente = this.enVuelo.get(clave);
      if (existente) {
        this.queryCache.registrarDeduplicado();
        return (await existente) as QueryResult<T>;
      }

      const promesa = (async () => {
        const resultado = await this.pool.query<T>(text, params);
        const paraCachear: QueryResult<T> = {
          rows: resultado.rows,
          rowCount: resultado.rowCount,
          command: resultado.command,
          oid: resultado.oid,
          fields: [],
        };
        await this.queryCache.guardar(text, params, paraCachear, ttlSeconds);
        return resultado;
      })();

      this.enVuelo.set(clave, promesa);
      try {
        return await promesa;
      } finally {
        this.enVuelo.delete(clave);
      }
    }

    const resultado = await this.pool.query<T>(text, params);

    if (!esLectura && invalidarCache && !this.queryCache.esControlTransaccion(text)) {
      await this.invalidarSegunSql(text);
    }

    return resultado;
  }

  private async invalidarSegunSql(text: string): Promise<void> {
    const tablas = this.queryCache.extraerTablasEscritura(text);
    if (tablas.length > 0) {
      await this.queryCache.invalidarTablas(tablas);
    } else {
      await this.queryCache.invalidarTodo();
    }
  }

  /**
   * Obtiene una conexión del pool (esperando en cola FIFO si todas están ocupadas).
   * Envuelve `client.query` para rastrear las tablas modificadas durante una
   * transacción (`BEGIN ... COMMIT`) e invalidar automáticamente el caché en Redis
   * cuando la transacción hace `COMMIT`.
   */
  async connect(): Promise<PoolClient> {
    const client = await this.pool.connect();
    const originalQuery = client.query.bind(client);
    const originalRelease = client.release.bind(client);
    const queryCache = this.queryCache;

    let enTransaccion = false;
    let invalidarTodoAlCommit = false;
    const tablasModificadas = new Set<string>();

    (client as any).query = (...args: any[]) => {
      const ultimoArg = args[args.length - 1];
      if (typeof ultimoArg === 'function') {
        return originalQuery(...args);
      }

      const primerArg = args[0];
      const sql = typeof primerArg === 'string' ? primerArg : primerArg?.text;

      return Promise.resolve(originalQuery(...args)).then(async (resultado: any) => {
        if (typeof sql !== 'string') return resultado;
        const sqlLimpio = sql.trim();

        if (/^(?:BEGIN|START\s+TRANSACTION)\b/i.test(sqlLimpio)) {
          enTransaccion = true;
          invalidarTodoAlCommit = false;
          tablasModificadas.clear();
          return resultado;
        }

        if (/^(?:COMMIT|END)\b/i.test(sqlLimpio)) {
          enTransaccion = false;
          if (invalidarTodoAlCommit) {
            invalidarTodoAlCommit = false;
            tablasModificadas.clear();
            await queryCache.invalidarTodo();
          } else if (tablasModificadas.size > 0) {
            const lista = Array.from(tablasModificadas);
            tablasModificadas.clear();
            await queryCache.invalidarTablas(lista);
          }
          return resultado;
        }

        if (/^ROLLBACK\b(?!\s+TO\b)/i.test(sqlLimpio)) {
          enTransaccion = false;
          invalidarTodoAlCommit = false;
          tablasModificadas.clear();
          return resultado;
        }

        if (!queryCache.esLectura(sql) && !queryCache.esControlTransaccion(sql)) {
          const tablas = queryCache.extraerTablasEscritura(sql);
          if (enTransaccion) {
            if (tablas.length > 0) {
              for (const t of tablas) tablasModificadas.add(t);
            } else {
              invalidarTodoAlCommit = true;
            }
          } else if (tablas.length > 0) {
            await queryCache.invalidarTablas(tablas);
          } else {
            await queryCache.invalidarTodo();
          }
        }

        return resultado;
      });
    };

    (client as any).release = (err?: Error | boolean) => {
      (client as any).query = originalQuery;
      (client as any).release = originalRelease;
      tablasModificadas.clear();
      return originalRelease(err);
    };

    return client;
  }

  stats(): DbPoolStats {
    const total = this.pool.totalCount;
    const idle = this.pool.idleCount;
    return {
      total,
      idle,
      active: Math.max(0, total - idle),
      waiting: this.pool.waitingCount,
      min: this.min,
      max: this.max,
      connectionTimeoutMillis: this.connectionTimeoutMillis,
    };
  }

  async ping(): Promise<'up' | 'down'> {
    try {
      await this.pool.query('SELECT 1');
      return 'up';
    } catch {
      return 'down';
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.min <= 0) return;
    const clientes: PoolClient[] = [];
    try {
      for (let i = 0; i < this.min; i++) {
        const c = await this.pool.connect();
        await c.query('SELECT 1');
        clientes.push(c);
      }
    } catch (e: any) {
      this.logger.warn(`No se pudo precalentar el pool: ${e?.message ?? e}`);
    } finally {
      clientes.forEach((c) => c.release());
    }
    this.logger.log(
      `Pool PostgreSQL listo (min ${this.min}, max ${this.max}, timeout cola ${this.connectionTimeoutMillis}ms).`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
