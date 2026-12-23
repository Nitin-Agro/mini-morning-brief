/**
 * Spreadsheet model for reviewing a price CSV before it is imported.
 *
 * The checks are a preview of the Python importer's rules (importer/validation.py) that
 * point at the exact cell that is wrong, so it can be fixed while typing. They never
 * decide anything: on import, the Python worker validates every row again and is the
 * only code that writes prices.
 */

export const COLUMNS = ["date", "symbol", "name", "sector", "open", "high", "low", "close", "volume"] as const;
export type Column = (typeof COLUMNS)[number];

export interface SheetRow {
  id: number;
  cells: string[]; // one per COLUMNS entry
}

export interface RowProblem {
  /** Column index the problem points at, or null when it concerns the whole row. */
  column: number | null;
  message: string;
}

export interface ParsedSheet {
  rows: SheetRow[];
  /** Columns the file was missing (left empty so they can be filled in). */
  missingColumns: Column[];
  /** Columns in the file that the import does not use (dropped). */
  extraColumns: string[];
}

const SYMBOL_PATTERN = /^[A-Z0-9&.-]{1,20}$/;
const DECIMAL_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const MIN_PRICE = 0.01;
const MAX_PRICE = 999_999_999_999.99;

let nextId = 1;
export const newRowId = () => nextId++;
export const emptyRow = (): SheetRow => ({ id: newRowId(), cells: COLUMNS.map(() => "") });

/** RFC 4180 CSV parser: quoted fields, escaped quotes, CRLF or LF, a leading BOM. */
export function parseCsvText(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      record.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || record.length) {
    record.push(field);
    records.push(record);
  }
  // Blank lines are ignored, as the importer does.
  return records.filter((r) => r.some((value) => value.trim() !== ""));
}

/** Maps the file's columns by header name, so column order doesn't matter. */
export function sheetFromCsv(text: string): ParsedSheet {
  const [header = [], ...body] = parseCsvText(text);
  const names = header.map((h) => h.trim().toLowerCase());
  const positions = COLUMNS.map((column) => names.indexOf(column));
  return {
    rows: body.map((values) => ({ id: newRowId(), cells: positions.map((p) => (p === -1 ? "" : (values[p] ?? "").trim())) })),
    missingColumns: COLUMNS.filter((_, i) => positions[i] === -1),
    extraColumns: header.filter((_, i) => !COLUMNS.includes(names[i] as Column) && header[i].trim() !== ""),
  };
}

const escapeField = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

/** Writes the sheet back out with the expected header; fully blank rows are left out. */
export function sheetToCsv(rows: SheetRow[]): string {
  const lines = [COLUMNS.join(",")];
  for (const row of rows) {
    if (row.cells.every((c) => c.trim() === "")) continue;
    lines.push(row.cells.map(escapeField).join(","));
  }
  return `${lines.join("\n")}\n`;
}

/** Tab-separated text, the format Excel and Google Sheets put on the clipboard. */
export function parseClipboard(text: string): string[][] {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => line.split("\t"));
}

const col = (name: Column) => COLUMNS.indexOf(name);

function checkPrice(value: string, name: Column, problems: RowProblem[]): number | null {
  const column = col(name);
  if (!value) return problems.push({ column, message: `${name} is missing` }), null;
  if (!DECIMAL_PATTERN.test(value)) return problems.push({ column, message: `${name} is not a number: '${value}'` }), null;
  const rounded = Math.round(Number(value) * 100) / 100;
  if (!Number.isFinite(rounded) || rounded > MAX_PRICE) return problems.push({ column, message: `${name} is too large: ${value}` }), null;
  if (rounded < MIN_PRICE) return problems.push({ column, message: `${name} must be a positive price, got ${value}` }), null;
  return rounded;
}

function checkRow(cells: string[]): RowProblem[] {
  const problems: RowProblem[] = [];
  const value = (name: Column) => (cells[col(name)] ?? "").trim();

  const date = value("date");
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(date)) {
    problems.push({ column: col("date"), message: date ? `date must be a real YYYY-MM-DD date, got '${date}'` : "date is missing" });
  }

  const symbol = value("symbol").toUpperCase();
  if (!symbol) problems.push({ column: col("symbol"), message: "symbol is missing" });
  else if (!SYMBOL_PATTERN.test(symbol)) problems.push({ column: col("symbol"), message: `symbol '${symbol}' is not valid` });

  if (!value("name")) problems.push({ column: col("name"), message: "name is missing" });
  if (!value("sector")) problems.push({ column: col("sector"), message: "sector is missing" });

  const open = checkPrice(value("open"), "open", problems);
  const high = checkPrice(value("high"), "high", problems);
  const low = checkPrice(value("low"), "low", problems);
  const close = checkPrice(value("close"), "close", problems);

  const volume = value("volume");
  if (!volume) problems.push({ column: col("volume"), message: "volume is missing" });
  else if (!DECIMAL_PATTERN.test(volume)) problems.push({ column: col("volume"), message: `volume is not a number: '${volume}'` });
  else if (!Number.isSafeInteger(Number(volume)) || Number(volume) < 0) {
    problems.push({ column: col("volume"), message: `volume must be a whole number of 0 or more, got ${volume}` });
  }

  if (high !== null && low !== null) {
    if (high < low) {
      problems.push({ column: col("high"), message: `high ${high} is below low ${low}` });
    } else {
      for (const [name, price] of [["open", open], ["close", close]] as const) {
        if (price !== null && (price < low || price > high)) {
          problems.push({ column: col(name), message: `${name} ${price} is outside the day's range ${low}–${high}` });
        }
      }
    }
  }
  return problems;
}

/**
 * Problems per row id. Rows that are blank are ignored (they are dropped on export).
 * Repeats of a (symbol, date) follow the importer: an exact copy is a duplicate, and rows
 * that disagree are all flagged because the import can't tell which one is right.
 */
export function validateSheet(rows: SheetRow[]): Map<number, RowProblem[]> {
  const result = new Map<number, RowProblem[]>();
  const seen = new Map<string, { index: number; row: SheetRow }[]>();

  rows.forEach((row, index) => {
    if (row.cells.every((c) => c.trim() === "")) return;
    const problems = checkRow(row.cells);
    if (problems.length) {
      result.set(row.id, problems);
      return;
    }
    const key = `${row.cells[col("symbol")].trim().toUpperCase()}|${row.cells[col("date")].trim()}`;
    const group = seen.get(key) ?? [];
    group.push({ index, row });
    seen.set(key, group);
  });

  const normalised = (row: SheetRow) => row.cells.map((c, i) => (i === col("symbol") ? c.trim().toUpperCase() : c.trim())).join("\u0000");
  for (const group of seen.values()) {
    if (group.length < 2) continue;
    const first = group[0];
    const allSame = group.every((g) => normalised(g.row) === normalised(first.row));
    for (const [i, entry] of group.entries()) {
      if (allSame && i === 0) continue;
      const message = allSame
        ? `duplicate of row ${first.index + 2}`
        : `conflicts with ${group
            .filter((g) => g !== entry)
            .map((g) => `row ${g.index + 2}`)
            .join(", ")} for the same stock and date`;
      result.set(entry.row.id, [{ column: null, message }]);
    }
  }
  return result;
}
