import { Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';
import type pg from 'pg';
import { pageMeta, type PaginationQueryDto } from '../common/pagination.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { PG_POOL } from '../database/database.module.js';
import type { ImportFileDto, ImportJobDetailDto, ImportJobDto, ImportJobPageDto } from './imports.dto.js';

/** A job still queued or running after this long was lost (e.g. the worker was stopped). */
const STALE_AFTER = '5 minutes';
/** How long to wait for the Python worker to finish one job. */
const WORKER_TIMEOUT_MS = 280_000;
export const WORKER_UNREACHABLE = 'The import service could not be reached. Nothing was changed. Please try again.';

const JOB_COLUMNS = `
  id, status, trigger, file_name AS "fileName", started_at AS "startedAt", finished_at AS "finishedAt",
  rows_read AS "rowsRead", rows_inserted AS "rowsInserted", rows_updated AS "rowsUpdated",
  rows_unchanged AS "rowsUnchanged", rows_skipped AS "rowsSkipped", error`;

/**
 * Import jobs. The API only stores the upload and reports progress: validating the rows
 * and writing prices is done by the Python import worker (importer/app.py), the same code
 * as the command-line importer, so there is one set of import rules.
 */
@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);

  constructor(
    @Inject(PG_POOL) private readonly db: pg.Pool,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Stores the upload as a queued job and hands it to the worker after the response is sent. */
  async enqueue(userId: string, fileName: string, content: string): Promise<ImportJobDto> {
    if (!this.config.importer) {
      throw new ServiceUnavailableException('Importing is not set up on this server yet. Please try again later.');
    }
    const { rows } = await this.db.query<ImportJobDto>(
      `INSERT INTO import_runs (source, trigger, status, file_name, requested_by, payload)
       VALUES ('upload', 'upload', 'queued', $1, $2, $3)
       RETURNING ${JOB_COLUMNS}`,
      [fileName, userId, content],
    );
    const job = rows[0];
    // waitUntil keeps a Vercel function alive until the worker answers; locally the promise just runs.
    waitUntil(this.dispatch(job.id).catch((error) => this.logger.error(`import ${job.id} could not be dispatched`, error)));
    return job;
  }

  /** Asks the Python worker to run the job. If it can't be reached, the job fails with a clear message. */
  async dispatch(id: number): Promise<void> {
    const importer = this.config.importer;
    try {
      if (!importer) throw new Error('IMPORTER_URL or IMPORTER_SECRET is not set');
      this.logger.log(`sending job ${id} to ${importer.url}/run`);
      const response = await fetch(`${importer.url}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${importer.secret}` },
        body: JSON.stringify({ jobId: id }),
        signal: AbortSignal.timeout(WORKER_TIMEOUT_MS),
      });
      if (response.ok) {
        this.logger.log(`job ${id}: worker answered ${(await response.text()).slice(0, 200)}`);
        return;
      }
      this.logger.error(`job ${id}: worker answered ${response.status} ${(await response.text()).slice(0, 200)}`);
    } catch (error) {
      this.logger.error(`import worker unreachable for job ${id}`, error as Error);
    }
    // Only a job the worker never finished is marked failed; a finished one keeps its result.
    await this.db.query(
      `UPDATE import_runs SET status = 'failed', error = $2, finished_at = now()
        WHERE id = $1 AND status IN ('queued', 'running')`,
      [id, WORKER_UNREACHABLE],
    );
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

  private async expireStaleJobs(): Promise<void> {
    await this.db.query(
      `UPDATE import_runs
          SET status = 'failed', error = 'The import stopped before finishing. Please upload the file again.',
              finished_at = now()
        WHERE status IN ('queued', 'running') AND started_at < now() - interval '${STALE_AFTER}'`,
    );
  }
}
