import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';
import { REQUIRED_TRADING_DAYS } from './brief.engine.js';
import type { InstrumentHistory } from './brief.types.js';

interface BarRow {
  symbol: string;
  name: string;
  sector: string;
  date: string;
  close: number;
  volume: number;
}

@Injectable()
export class BriefRepository {
  constructor(@Inject(PG_POOL) private readonly db: pg.Pool) {}

  async tradingDates(): Promise<string[]> {
    const { rows } = await this.db.query<{ d: string }>(
      'SELECT DISTINCT trade_date AS d FROM daily_prices ORDER BY d DESC',
    );
    return rows.map((r) => r.d);
  }

  /**
   * The last 21 bars (brief date + previous 20) per symbol, on or before the brief date.
   * Symbols with no bars at all still come back, with an empty history.
   */
  async histories(symbols: string[], briefDate: string): Promise<InstrumentHistory[]> {
    if (symbols.length === 0) return [];

    const [instruments, bars] = await Promise.all([
      this.db.query<Omit<BarRow, 'date' | 'close' | 'volume'>>(
        'SELECT symbol, name, sector FROM instruments WHERE symbol = ANY($1::text[])',
        [symbols],
      ),
      this.db.query<BarRow>(
        `SELECT symbol, trade_date AS date, close, volume FROM (
           SELECT p.*, row_number() OVER (PARTITION BY symbol ORDER BY trade_date DESC) AS rn
             FROM daily_prices p
            WHERE p.symbol = ANY($1::text[]) AND p.trade_date <= $2
         ) recent
         WHERE rn <= $3
         ORDER BY symbol, trade_date`,
        [symbols, briefDate, REQUIRED_TRADING_DAYS],
      ),
    ]);

    const histories = new Map<string, InstrumentHistory>(
      instruments.rows.map((i) => [i.symbol, { symbol: i.symbol, name: i.name, sector: i.sector, bars: [] }]),
    );
    for (const row of bars.rows) {
      histories.get(row.symbol)?.bars.push({ date: row.date, close: row.close, volume: row.volume });
    }
    return [...histories.values()];
  }
}
