import { Global, Inject, Injectable, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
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
      useFactory: (config: AppConfig) => {
        const pool = new pg.Pool({
          connectionString: config.databaseUrl,
          // Small pool: on serverless hosts each instance holds its own connections.
          max: 5,
          // Fail with a logged error instead of hanging when the database can't be reached.
          connectionTimeoutMillis: 10_000,
          idleTimeoutMillis: 30_000,
          query_timeout: 20_000,
        });
        // An idle client losing its connection must be logged, not crash the process.
        pool.on('error', (error) => new Logger('Database').error(`idle connection error: ${error.message}`));
        return pool;
      },
    },
    PoolShutdown,
  ],
  exports: [APP_CONFIG, PG_POOL],
})
export class DatabaseModule {}
