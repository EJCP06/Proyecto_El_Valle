import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../../common/database/database.service';
import { RedisService } from '../../common/cache/redis.service';
import { QueryCacheService } from '../../common/cache/query-cache.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly queryCache: QueryCacheService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  async check() {
    return {
      status: 'ok',
      env: this.config.get<string>('NODE_ENV') || 'development',
      redis: await this.redis.ping(),
      queryCache: this.queryCache.stats(),
      dbPool: this.db.stats(),
      timestamp: new Date().toISOString(),
    };
  }
}
