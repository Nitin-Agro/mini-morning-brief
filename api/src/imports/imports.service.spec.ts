import type pg from 'pg';
import type { AppConfig } from '../config.js';
import { ImportsService, WORKER_UNREACHABLE } from './imports.service.js';

const config = { importerUrl: 'http://worker.test', importerSecret: 's'.repeat(32) } as AppConfig;

function setup() {
  const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
  const service = new ImportsService({ query } as unknown as pg.Pool, config);
  return { service, query };
}

describe('ImportsService.dispatch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('hands the job to the Python worker with the shared secret', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { service, query } = setup();

    await service.dispatch(12);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://worker.test/run');
    expect(init.headers.Authorization).toBe(`Bearer ${'s'.repeat(32)}`);
    expect(JSON.parse(init.body)).toEqual({ jobId: 12 });
    expect(query).not.toHaveBeenCalled();
  });

  it.each([
    ['the worker is down', () => Promise.reject(new TypeError('fetch failed'))],
    ['the worker answers with an error', () => Promise.resolve(new Response('', { status: 500 }))],
  ])('fails an unfinished job when %s', async (_, respond) => {
    vi.stubGlobal('fetch', vi.fn(respond));
    const { service, query } = setup();

    await service.dispatch(12);

    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("status IN ('queued', 'running')");
    expect(params).toEqual([12, WORKER_UNREACHABLE]);
  });
});
