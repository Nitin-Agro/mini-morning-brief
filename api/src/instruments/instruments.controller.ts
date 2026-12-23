import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type pg from 'pg';
import { CurrentUser, SESSION_COOKIE, type SessionUser } from '../auth/auth.guard.js';
import { pageMeta } from '../common/pagination.js';
import { PG_POOL } from '../database/database.module.js';
import { type InstrumentDto, InstrumentPageDto, InstrumentQueryDto } from './instruments.dto.js';

/** Escapes LIKE wildcards so a search for "50%" matches literally. */
const likePattern = (term: string) => `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

@ApiTags('instruments')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('instruments')
export class InstrumentsController {
  constructor(@Inject(PG_POOL) private readonly db: pg.Pool) {}

  @Get()
  @ApiOperation({ summary: 'List available stocks, with their latest close' })
  @ApiOkResponse({ type: InstrumentPageDto })
  async list(@Query() query: InstrumentQueryDto, @CurrentUser() user: SessionUser): Promise<InstrumentPageDto> {
    const search = query.search ? likePattern(query.search) : null;
    const filter = `($1::text IS NULL OR i.symbol ILIKE $1 OR i.name ILIKE $1 OR i.sector ILIKE $1)`;

    const [{ rows }, count] = await Promise.all([
      this.db.query<InstrumentDto>(
        `SELECT i.symbol, i.name, i.sector,
                last.close AS "lastClose", last.trade_date AS "lastDate",
                (w.symbol IS NOT NULL) AS "inWatchlist"
           FROM instruments i
           LEFT JOIN LATERAL (
             SELECT close, trade_date FROM daily_prices p
              WHERE p.symbol = i.symbol ORDER BY trade_date DESC LIMIT 1
           ) last ON true
           LEFT JOIN watchlist_items w ON w.symbol = i.symbol AND w.user_id = $2
          WHERE ${filter}
          ORDER BY i.symbol
          LIMIT $3 OFFSET $4`,
        [search, user.id, query.limit, query.offset],
      ),
      this.db.query<{ total: number }>(`SELECT count(*)::int AS total FROM instruments i WHERE ${filter}`, [search]),
    ]);

    return { data: rows, meta: pageMeta(query, count.rows[0].total) };
  }
}
