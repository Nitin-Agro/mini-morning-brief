/**
 * CSV parsing and row validation for uploaded price files. Pure functions, no database.
 *
 * The rules match importer/validation.py (the command-line importer) exactly, and both
 * are tested against the sample file, which must give 441 rows and the same 4 skips.
 */
import { parse } from 'csv-parse/sync';

export const EXPECTED_COLUMNS = ['date', 'symbol', 'name', 'sector', 'open', 'high', 'low', 'close', 'volume'] as const;
const SYMBOL_PATTERN = /^[A-Z0-9&.-]{1,20}$/;
const DECIMAL_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const MIN_PRICE = 0.01;
const MAX_PRICE = 999_999_999_999.99;

export interface PriceRow {
  tradeDate: string;
  symbol: string;
  name: string;
  sector: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SkippedRow {
  line: number;
  symbol: string;
  date: string;
  reason: string;
}

export interface ParseResult {
  rows: PriceRow[];
  skipped: SkippedRow[];
  rowsRead: number;
}

export class CsvFormatError extends Error {}

type RawRow = Record<string, string | undefined>;

class RowError extends Error {}

const text = (raw: RawRow, column: string) => (raw[column] ?? '').trim();

function required(raw: RawRow, column: string): string {
  const value = text(raw, column);
  if (!value) throw new RowError(`${column} is missing`);
  return value;
}

function price(raw: RawRow, column: string): number {
  const value = required(raw, column);
  if (!DECIMAL_PATTERN.test(value)) throw new RowError(`${column} is not a number: '${value}'`);
  // Round to the stored precision first: 0.004 would be stored as 0.00.
  const rounded = Math.round(Number(value) * 100) / 100;
  if (!Number.isFinite(rounded) || rounded > MAX_PRICE) throw new RowError(`${column} is too large: ${value}`);
  if (rounded < MIN_PRICE) throw new RowError(`${column} must be a positive price, got ${value}`);
  return rounded;
}

function volume(raw: RawRow): number {
  const value = required(raw, 'volume');
  if (!DECIMAL_PATTERN.test(value)) throw new RowError(`volume is not a number: '${value}'`);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new RowError(`volume must be a whole number of 0 or more, got ${value}`);
  }
  return number;
}

function tradeDate(raw: RawRow): string {
  const value = text(raw, 'date');
  const parsed = new Date(`${value}T00:00:00Z`);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
  if (!valid) throw new RowError(`date must be a real YYYY-MM-DD date, got '${value}'`);
  return value;
}

export function parseRow(raw: RawRow): PriceRow {
  const symbol = required(raw, 'symbol').toUpperCase();
  if (!SYMBOL_PATTERN.test(symbol)) throw new RowError(`symbol '${symbol}' is not valid`);

  const row: PriceRow = {
    tradeDate: tradeDate(raw),
    symbol,
    name: required(raw, 'name'),
    sector: required(raw, 'sector'),
    open: price(raw, 'open'),
    high: price(raw, 'high'),
    low: price(raw, 'low'),
    close: price(raw, 'close'),
    volume: volume(raw),
  };

  if (row.high < row.low) throw new RowError(`high ${row.high} is below low ${row.low}`);
  for (const column of ['open', 'close'] as const) {
    if (row[column] < row.low || row[column] > row.high) {
      throw new RowError(`${column} ${row[column]} is outside the day's range ${row.low}–${row.high}`);
    }
  }
  return row;
}

const sameRow = (a: PriceRow, b: PriceRow) =>
  (Object.keys(a) as (keyof PriceRow)[]).every((key) => a[key] === b[key]);

/**
 * Validates every row, then resolves repeats of the same (symbol, date):
 *  - an exact copy of a row already seen is skipped as a duplicate;
 *  - two valid rows that disagree are both skipped, because there is no way to tell which is right.
 */
export function parseCsv(content: string): ParseResult {
  let records: RawRow[];
  try {
    records = parse(content, { columns: true, bom: true, skip_empty_lines: true, trim: true, relax_column_count: true });
  } catch (error) {
    throw new CsvFormatError(`The file is not valid CSV: ${(error as Error).message}`);
  }

  const header = records.length > 0 ? Object.keys(records[0]) : parseHeader(content);
  const missing = EXPECTED_COLUMNS.filter((column) => !header.includes(column));
  if (missing.length) throw new CsvFormatError(`The CSV is missing required columns: ${missing.join(', ')}`);

  const skipped: SkippedRow[] = [];
  const firstSeen = new Map<string, { line: number; row: PriceRow }>();
  const conflicted = new Set<string>();

  records.forEach((raw, index) => {
    const line = index + 2; // line 1 is the header
    let row: PriceRow;
    try {
      row = parseRow(raw);
    } catch (error) {
      if (!(error instanceof RowError)) throw error;
      skipped.push({ line, symbol: text(raw, 'symbol'), date: text(raw, 'date'), reason: error.message });
      return;
    }

    const key = `${row.symbol}|${row.tradeDate}`;
    const seen = firstSeen.get(key);
    if (conflicted.has(key)) {
      skipped.push({ line, symbol: row.symbol, date: row.tradeDate, reason: 'conflicts with another row for the same day' });
    } else if (!seen) {
      firstSeen.set(key, { line, row });
    } else if (sameRow(seen.row, row)) {
      skipped.push({ line, symbol: row.symbol, date: row.tradeDate, reason: `exact duplicate of line ${seen.line}` });
    } else {
      firstSeen.delete(key);
      conflicted.add(key);
      const reason = `conflicting values for the same day (lines ${seen.line} and ${line}); both skipped`;
      skipped.push({ line: seen.line, symbol: row.symbol, date: row.tradeDate, reason }, { line, symbol: row.symbol, date: row.tradeDate, reason });
    }
  });

  return {
    rows: [...firstSeen.values()].map((entry) => entry.row),
    skipped: skipped.sort((a, b) => a.line - b.line),
    rowsRead: records.length,
  };
}

function parseHeader(content: string): string[] {
  const firstLine = content.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  return firstLine.split(',').map((h) => h.trim());
}
