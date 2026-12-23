import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';
import type pg from 'pg';
import { pageMeta, type PaginationQueryDto } from '../common/pagination.js';
import { PG_POOL } from '../database/database.module.js';
import { CsvFormatError, parseCsv, type ParseResult, type PriceRow } from './csv-import.js';
import type { ImportFileDto, ImportJobDetailDto, ImportJobDto, ImportJobPageDto } from './imports.dto.js';

/** Only one import writes at a time, so two uploads can't interleave their upserts. */
const IMPORT_LOCK_KEY = 742_002;
/** A job still queued or running after this long was lost (e.g. the function was stopped). */
const STALE_AFTER = '5 minutes';

const JOB_COLUMNS = `
  id, status, trigger, file_name AS "fileName", started_at AS "startedAt", finished_at AS "finishedAt",
  rows_read AS "rowsRead", rows_inserted AS "rowsInserted", rows_updated AS "rowsUpdated",
  rows_unchanged AS "rowsUnchanged", rows_skipped AS "rowsSkipped", error`;

interface WriteCounts {
  inserted: number;
  updated: number;
}

@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);

  constructor(@Inject(PG_POOL) private readonly db: pg.Pool) {}

  /** Stores the upload as a queued job and starts processing it after the response is sent. */
  async enqueue(userId: string, fileName: string, content: string): Promise<ImportJobDto> {
    const { rows } = await this.db.query<ImportJobDto>(
      `INSERT INTO import_runs (source, trigger, status, file_name, requested_by, payload)
       VALUES ('upload', 'upload', 'queued', $1, $2, $3)
       RETURNING ${JOB_COLUMNS}`,
      [fileName, userId, content],
    );
    const job = rows[0];
    // waitUntil keeps a Vercel function alive until the job finishes; locally the promise just runs.
    const work = this.process(job.id).catch((error) => this.logger.error(`import ${job.id} crashed`, error));
    waitUntil(work);
    return job;
  }

  async process(id: number): Promise<void> {
    const claimed = await this.db.query<{ payload: string }>(
      `UPDATE import_runs SET status = 'running' WHERE id = $1 AND status = 'queued' RETURNING payload`,
      [id],
    );
    if (claimed.rowCount === 0) return; // already taken by another worker

    let parsed: ParseResult;
    try {
      parsed = parseCsv(claimed.rows[0].payload);
    } catch (error) {
      const message = error instanceof CsvFormatError ? error.message : 'The file could not be read.';
      await this.fail(id, message);
      return;
    }

    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [IMPORT_LOCK_KEY]);
      await this.upsertInstruments(client, parsed.rows);
      const counts = await this.upsertPrices(client, parsed.rows);
      await client.query(
        `UPDATE import_runs
            SET status = 'succeeded', finished_at = now(),
                rows_read = $2::int, rows_inserted = $3::int, rows_updated = $4::int, rows_unchanged = $5::int,
                rows_upserted = $3::int + $4::int, rows_skipped = $6::int, skipped = $7::jsonb
          WHERE id = $1`,
        [
          id,
          parsed.rowsRead,
          counts.inserted,
          counts.updated,
          parsed.rows.length - counts.inserted - counts.updated,
          parsed.skipped.length,
          JSON.stringify(parsed.skipped),
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      this.logger.error(`import ${id} failed`, error);
      await this.fail(id, 'Saving the data failed. Nothing was changed. Please try again.');
    } finally {
      client.release();
    }
  }

  async list(query: PaginationQueryDto): Promise<ImportJobPageDto> {
    await this.expireStaleJobs();
    const [{ rows }, count] = await Promise.all([
      this.db.query<ImportJobDto>(`SELECT ${JOB_COLUMNS} FROM import_runs ORDER BY started_at DESC, id DESC LIMIT $1 OFFSET $2`, [
        query.limit,
        query.offset,
      ]),
      this.db.query<{ total: number }>('SELECT count(*)::int AS total FROM import_runs'),
    ]);
    return { data: rows, meta: pageMeta(query, count.rows[0].total) };
  }

  async get(id: number): Promise<ImportJobDetailDto> {
    await this.expireStaleJobs();
    const { rows } = await this.db.query<ImportJobDetailDto>(`SELECT ${JOB_COLUMNS}, skipped, payload IS NOT NULL AS "hasFile" FROM import_runs WHERE id = $1`, [id]);
    if (!rows[0]) throw new NotFoundException(`Import ${id} does not exist.`);
    return rows[0];
  }

  /** The uploaded file, kept so it can be repaired in the app and imported again. */
  async getFile(id: number): Promise<ImportFileDto> {
    const { rows } = await this.db.query<{ fileName: string | null; content: string | null }>(
      'SELECT file_name AS "fileName", payload AS content FROM import_runs WHERE id = $1',
      [id],
    );
    if (!rows[0]) throw new NotFoundException(`Import ${id} does not exist.`);
    if (rows[0].content === null) {
      throw new NotFoundException('The original file is only kept for uploads made in the app, not for command-line imports.');
    }
    return { fileName: rows[0].fileName ?? `import-${id}.csv`, content: rows[0].content };
  }

  private async fail(id: number, message: string): Promise<void> {
    await this.db.query(
      `UPDATE import_runs SET status = 'failed', error = $2, finished_at = now() WHERE id = $1`,
      [id, message],
    );
  }

  private async expireStaleJobs(): Promise<void> {
    await this.db.query(
      `UPDATE import_runs
          SET status = 'failed', error = 'The import stopped before finishing. Please upload the file again.',
              finished_at = now()
        WHERE status IN ('queued', 'running') AND started_at < now() - interval '${STALE_AFTER}'`,
    );
  }

  private async upsertInstruments(client: pg.PoolClient, rows: PriceRow[]): Promise<void> {
    // Name and sector come from each symbol's most recent row.
    const latest = new Map<string, PriceRow>();
    for (const row of rows) {
      const current = latest.get(row.symbol);
      if (!current || row.tradeDate > current.tradeDate) latest.set(row.symbol, row);
    }
    const items = [...latest.values()];
    await client.query(
      `INSERT INTO instruments (symbol, name, sector)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[])
       ON CONFLICT (symbol) DO UPDATE SET name = EXCLUDED.name, sector = EXCLUDED.sector, updated_at = now()
       WHERE (instruments.name, instruments.sector) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.sector)`,
      [items.map((r) => r.symbol), items.map((r) => r.name), items.map((r) => r.sector)],
    );
  }

  /** One statement for the whole file; unchanged rows are skipped by the WHERE clause, so re-imports are no-ops. */
  private async upsertPrices(client: pg.PoolClient, rows: PriceRow[]): Promise<WriteCounts> {
    const column = <K extends keyof PriceRow>(key: K) => rows.map((r) => r[key]);
    const { rows: written } = await client.query<{ inserted: boolean }>(
      `INSERT INTO daily_prices (symbol, trade_date, open, high, low, close, volume)
       SELECT * FROM unnest($1::text[], $2::date[], $3::numeric[], $4::numeric[], $5::numeric[], $6::numeric[], $7::bigint[])
       ON CONFLICT (symbol, trade_date) DO UPDATE
         SET open = EXCLUDED.open, high = EXCLUDED.high, low = EXCLUDED.low,
             close = EXCLUDED.close, volume = EXCLUDED.volume, imported_at = now()
       WHERE (daily_prices.open, daily_prices.high, daily_prices.low, daily_prices.close, daily_prices.volume)
             IS DISTINCT FROM (EXCLUDED.open, EXCLUDED.high, EXCLUDED.low, EXCLUDED.close, EXCLUDED.volume)
       RETURNING (xmax = 0) AS inserted`,
      [
        column('symbol'),
        column('tradeDate'),
        column('open'),
        column('high'),
        column('low'),
        column('close'),
        column('volume'),
      ],
    );
    const inserted = written.filter((r) => r.inserted).length;
    return { inserted, updated: written.length - inserted };
  }
}
