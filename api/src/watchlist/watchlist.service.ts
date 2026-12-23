import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type pg from 'pg';
import { pageMeta, type PaginationQueryDto } from '../common/pagination.js';
import { PG_POOL } from '../database/database.module.js';
import type { WatchlistItemDto, WatchlistPageDto } from './watchlist.dto.js';

export const MAX_WATCHLIST_SIZE = 50;
const FOREIGN_KEY_VIOLATION = '23503';

const ITEM_COLUMNS = `
  w.symbol, i.name, i.sector, w.added_at AS "addedAt",
  (SELECT close FROM daily_prices p WHERE p.symbol = w.symbol ORDER BY trade_date DESC LIMIT 1) AS "lastClose"`;

@Injectable()
export class WatchlistService {
  constructor(@Inject(PG_POOL) private readonly db: pg.Pool) {}

  async list(userId: string, query: PaginationQueryDto): Promise<WatchlistPageDto> {
    const [{ rows }, count] = await Promise.all([
      this.db.query<WatchlistItemDto>(
        `SELECT ${ITEM_COLUMNS}
           FROM watchlist_items w JOIN instruments i USING (symbol)
          WHERE w.user_id = $1
          ORDER BY w.added_at DESC, w.symbol
          LIMIT $2 OFFSET $3`,
        [userId, query.limit, query.offset],
      ),
      this.count(userId),
    ]);
    return { data: rows, meta: pageMeta(query, count) };
  }

  /** Every watched symbol, for the brief (which must consider the whole list before paginating). */
  async symbols(userId: string): Promise<string[]> {
    const { rows } = await this.db.query<{ symbol: string }>(
      'SELECT symbol FROM watchlist_items WHERE user_id = $1',
      [userId],
    );
    return rows.map((r) => r.symbol);
  }

  async add(userId: string, symbol: string): Promise<WatchlistItemDto> {
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      // Serialises adds for one user, so two parallel requests can't both pass the size check.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);

      const known = await client.query('SELECT 1 FROM instruments WHERE symbol = $1', [symbol]);
      if (known.rowCount === 0) {
        throw new NotFoundException(`Unknown symbol '${symbol}'. Use GET /instruments to see available stocks.`);
      }
      const { rows: countRows } = await client.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM watchlist_items WHERE user_id = $1',
        [userId],
      );
      if (countRows[0].n >= MAX_WATCHLIST_SIZE) {
        throw new BadRequestException(`A watchlist can hold at most ${MAX_WATCHLIST_SIZE} stocks.`);
      }
      const inserted = await client.query(
        'INSERT INTO watchlist_items (user_id, symbol) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [userId, symbol],
      );
      if (inserted.rowCount === 0) throw new ConflictException(`${symbol} is already on your watchlist.`);

      const { rows } = await client.query<WatchlistItemDto>(
        `SELECT ${ITEM_COLUMNS} FROM watchlist_items w JOIN instruments i USING (symbol)
          WHERE w.user_id = $1 AND w.symbol = $2`,
        [userId, symbol],
      );
      await client.query('COMMIT');
      return rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      // The account was deleted while its session cookie was still valid.
      if ((error as { code?: string }).code === FOREIGN_KEY_VIOLATION) {
        throw new UnauthorizedException('This account no longer exists. Please sign in again.');
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async remove(userId: string, symbol: string): Promise<void> {
    const deleted = await this.db.query('DELETE FROM watchlist_items WHERE user_id = $1 AND symbol = $2', [
      userId,
      symbol,
    ]);
    if (deleted.rowCount === 0) throw new NotFoundException(`${symbol} is not on your watchlist.`);
  }

  private async count(userId: string): Promise<number> {
    const { rows } = await this.db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM watchlist_items WHERE user_id = $1',
      [userId],
    );
    return rows[0].n;
  }
}
