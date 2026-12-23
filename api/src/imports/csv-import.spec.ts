import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CsvFormatError, parseCsv } from './csv-import.js';

const HEADER = 'date,symbol,name,sector,open,high,low,close,volume';
const GOOD = '2026-12-17,alphaeng,Alpha Engineering Ltd,Capital Goods,1400,1420.5,1395,1412.71,466000';

const csv = (...lines: string[]) => [HEADER, ...lines].join('\n');

describe('parseCsv', () => {
  it('accepts a good row and normalises the symbol', () => {
    const { rows, skipped } = parseCsv(csv(GOOD));
    expect(skipped).toEqual([]);
    expect(rows[0]).toMatchObject({ symbol: 'ALPHAENG', close: 1412.71, volume: 466000, tradeDate: '2026-12-17' });
  });

  it.each([
    ['missing volume', '2026-12-17,A,Name,Sec,10,11,9,10,'],
    ['negative close and high below low', '2026-12-17,A,Name,Sec,2100,2090,2110,-5,90000'],
    ['impossible date', '2026-13-01,A,Name,Sec,10,11,9,10,100'],
    ['close outside the range', '2026-12-17,A,Name,Sec,10,11,9,12,100'],
    ['fractional volume', '2026-12-17,A,Name,Sec,10,11,9,10,10.5'],
    ['price that rounds to zero', '2026-12-17,A,Name,Sec,0.004,0.004,0.001,0.004,100'],
    ['text in a price', '2026-12-17,A,Name,Sec,abc,11,9,10,100'],
  ])('skips a row with %s', (_, line) => {
    const { rows, skipped } = parseCsv(csv(line));
    expect(rows).toEqual([]);
    expect(skipped).toHaveLength(1);
    expect(skipped[0].line).toBe(2);
  });

  it('keeps the first of two identical rows', () => {
    const { rows, skipped } = parseCsv(csv(GOOD, GOOD));
    expect(rows).toHaveLength(1);
    expect(skipped[0].reason).toBe('exact duplicate of line 2');
  });

  it('drops both rows when two valid rows disagree', () => {
    const conflicting = GOOD.replace('1412.71', '1401');
    const { rows, skipped } = parseCsv(csv(GOOD, conflicting, GOOD));
    expect(rows).toEqual([]);
    expect(skipped).toHaveLength(3);
  });

  it('rejects a file without the expected columns', () => {
    expect(() => parseCsv('date,symbol\n2026-12-17,A')).toThrow(CsvFormatError);
  });

  it('gives the same result as the Python importer on the sample file', () => {
    const sample = readFileSync(join(import.meta.dirname, '../../../data/prices.csv'), 'utf8');
    const { rows, skipped, rowsRead } = parseCsv(sample);

    expect(rowsRead).toBe(445);
    expect(rows).toHaveLength(441);
    expect(skipped.map((s) => s.line)).toEqual([145, 153, 322, 395]);
  });
});
