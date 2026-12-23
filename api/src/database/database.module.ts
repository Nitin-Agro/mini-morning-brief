import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import pg from 'pg';
import { APP_CONFIG, type AppConfig, loadConfig } from '../config.js';

// Return DATE columns as 'YYYY-MM-DD' strings: converting them to JS Dates would shift
// them by the server's timezone offset. NUMERIC and BIGINT values here fit safely in a JS number.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => Number(value));
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));

export const PG_POOL = Symbol('PG_POOL');

@Injectable()
class PoolShutdown implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    { provide: APP_CONFIG, useFactory: loadConfig },
    {
      provide: PG_POOL,
      inject: [APP_CONFIG],
      // Small pool: on serverless hosts each instance holds its own connections.
      useFactory: (config: AppConfig) => new pg.Pool({ connectionString: config.databaseUrl, max: 5 }),
    },
    PoolShutdown,
  ],
  exports: [APP_CONFIG, PG_POOL],
})
export class DatabaseModule {}
