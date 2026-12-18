import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service';
import { QueryCacheService } from '../cache/query-cache.service';

@Global()
@Module({
  providers: [DatabaseService, QueryCacheService],
  exports: [DatabaseService, QueryCacheService],
})
export class DatabaseModule {}
