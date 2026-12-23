import { Controller, Get, Inject, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type pg from 'pg';
import { AuthModule } from './auth/auth.module.js';
import { RateLimitGuard, SkipRateLimit } from './common/rate-limit.js';
import { Public } from './auth/auth.guard.js';
import { BriefController } from './brief/brief.controller.js';
import { BriefRepository } from './brief/brief.repository.js';
import { BriefService } from './brief/brief.service.js';
import { DatabaseModule, PG_POOL } from './database/database.module.js';
import { ImportsController } from './imports/imports.controller.js';
import { ImportsService } from './imports/imports.service.js';
import { InstrumentsController } from './instruments/instruments.controller.js';
import { WatchlistController } from './watchlist/watchlist.controller.js';
import { WatchlistService } from './watchlist/watchlist.service.js';

@ApiTags('health')
@Controller('health')
class HealthController {
  constructor(@Inject(PG_POOL) private readonly db: pg.Pool) {}

  @Public()
  @SkipRateLimit()
  @Get()
  @ApiOperation({ summary: 'Liveness and database check' })
  @ApiOkResponse({ schema: { example: { status: 'ok', database: 'up' } } })
  async check() {
    await this.db.query('SELECT 1');
    return { status: 'ok', database: 'up' };
  }
}

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [HealthController, InstrumentsController, WatchlistController, BriefController, ImportsController],
  providers: [WatchlistService, BriefRepository, BriefService, ImportsService, { provide: APP_GUARD, useClass: RateLimitGuard }],
})
export class AppModule {}
