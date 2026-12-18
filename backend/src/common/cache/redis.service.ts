import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Redis opcional. Si REDIS_URL no está configurada o Redis no responde,
 * todos los métodos devuelven vacío y la aplicación sigue contra PostgreSQL.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly redis: Redis | null = null;
  private disponible = false;

  constructor(config: ConfigService) {
    const redisUrl = config.get<string>('REDIS_URL')?.trim();
    if (!redisUrl) {
      this.logger.log('REDIS_URL no configurada; caché Redis deshabilitado.');
      return;
    }
    this.redis = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
      connectTimeout: 1500,
    });
    this.redis.on('error', () => {
      this.disponible = false;
    });
    this.redis.on('ready', () => {
      this.disponible = true;
    });
    this.redis
      .connect()
      .then(() => {
        this.disponible = true;
        this.logger.log('Caché Redis habilitado.');
      })
      .catch(() => {
        this.logger.warn('Redis no disponible; sesiones y permisos irán directo a PostgreSQL.');
      });
  }

  onModuleDestroy(): void {
    this.redis?.disconnect();
  }

  get habilitado(): boolean {
    return this.redis !== null && this.disponible;
  }

  /**
   * Acceso al cliente Redis subyacente (para operaciones avanzadas como multi/smembers).
   * Devuelve null si Redis no está habilitado.
   */
  getRedis(): Redis | null {
    return this.redis;
  }

  async ping(): Promise<'up' | 'down' | 'disabled'> {
    if (!this.redis) return 'disabled';
    try {
      return (await this.redis.ping()) === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.habilitado) return null;
    try {
      const raw = await this.redis.get(key);
      if (raw === null) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.habilitado) return;
    try {
      await this.redis.setex(key, Math.max(1, Math.floor(ttlSeconds)), JSON.stringify(value));
    } catch {
      /* Redis opcional */
    }
  }

  async del(key: string): Promise<void> {
    if (!this.habilitado) return;
    try {
      await this.redis.del(key);
    } catch {
      /* Redis opcional */
    }
  }

  async delByPattern(pattern: string): Promise<number> {
    if (!this.habilitado) return 0;
    let borradas = 0;
    try {
      let cursor = '0';
      do {
        const [siguiente, keys] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = siguiente;
        if (keys.length > 0) {
          await this.redis.del(...keys);
          borradas += keys.length;
        }
      } while (cursor !== '0');
    } catch {
      /* Redis opcional */
    }
    return borradas;
  }
}
