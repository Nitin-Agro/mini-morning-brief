"""
Loads end-of-day prices from a CSV into PostgreSQL.

    python import_prices.py [path-or-url-to-csv]

This module is the only place prices are written. It runs in two ways:
  * from the command line (this file), for files outside the app;
  * as the import worker (app.py), for files uploaded in the web app.

Safe to run repeatedly: rows are upserted on (symbol, trade_date), so a second
run with the same file changes nothing. Invalid rows are skipped with a reason,
and every run is recorded in the import_runs table.
"""

from __future__ import annotations

import csv
import io
import json
import logging
import os
import sys
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

import psycopg

from validation import EXPECTED_COLUMNS, PriceRow, RowError, parse_row

DEFAULT_SOURCE = Path(__file__).resolve().parent.parent / "data" / "prices.csv"
# Only one import writes at a time, so two imports can't interleave their upserts.
IMPORT_LOCK_KEY = 742_002

log = logging.getLogger("importer")


class CsvFormatError(ValueError):
    """The file as a whole can't be imported (not CSV, or required columns missing)."""


@dataclass
class Skipped:
    line: int
    symbol: str
    date: str
    reason: str


@dataclass
class ParseResult:
    rows: list[PriceRow] = field(default_factory=list)
    skipped: list[Skipped] = field(default_factory=list)
    rows_read: int = 0


@dataclass
class WriteCounts:
    inserted: int
    updated: int


def read_source(source: str) -> str:
    if source.startswith(("http://", "https://")):
        with urllib.request.urlopen(source, timeout=30) as response:  # noqa: S310 - URL is operator-supplied
            return response.read().decode("utf-8-sig")
    return Path(source).read_text(encoding="utf-8-sig")


def parse_csv(text: str) -> ParseResult:
    """
    Validates every row, then resolves repeats of the same (symbol, date):
      * an exact copy of a row already seen is skipped as a duplicate;
      * two valid rows that disagree are both skipped, because there is no way
        to tell which one is right, and guessing would put a wrong number in the brief.
    Raises CsvFormatError when the file itself is unusable.
    """
    reader = csv.DictReader(io.StringIO(text.removeprefix("\ufeff")))
    try:
        header = reader.fieldnames or []
    except csv.Error as error:
        raise CsvFormatError(f"The file is not valid CSV: {error}") from None
    # Header names are matched loosely, so " Close" or "CLOSE" still work.
    reader.fieldnames = [name.strip().lower() for name in header]
    missing = [c for c in EXPECTED_COLUMNS if c not in reader.fieldnames]
    if missing:
        raise CsvFormatError(f"The CSV is missing required columns: {', '.join(missing)}")

    result = ParseResult()
    first_seen: dict[tuple[str, object], tuple[int, PriceRow]] = {}
    conflicted: set[tuple[str, object]] = set()

    try:
        for line, raw in enumerate(reader, start=2):  # line 1 is the header
            result.rows_read += 1
            try:
                row = parse_row(raw)
            except RowError as error:
                result.skipped.append(Skipped(line, (raw.get("symbol") or "").strip(), (raw.get("date") or "").strip(), str(error)))
                continue

            key = (row.symbol, row.trade_date)
            if key in conflicted:
                result.skipped.append(Skipped(line, row.symbol, str(row.trade_date), "conflicts with another row for the same day"))
            elif key not in first_seen:
                first_seen[key] = (line, row)
            elif first_seen[key][1] == row:
                result.skipped.append(Skipped(line, row.symbol, str(row.trade_date), f"exact duplicate of line {first_seen[key][0]}"))
            else:
                first_line, _ = first_seen.pop(key)
                conflicted.add(key)
                reason = f"conflicting values for the same day (lines {first_line} and {line}); both skipped"
                result.skipped.append(Skipped(first_line, row.symbol, str(row.trade_date), reason))
                result.skipped.append(Skipped(line, row.symbol, str(row.trade_date), reason))
    except csv.Error as error:
        raise CsvFormatError(f"The file is not valid CSV: {error}") from None

    result.rows = [row for _, row in first_seen.values()]
    result.skipped.sort(key=lambda s: s.line)
    return result


def latest_instrument_details(rows: list[PriceRow]) -> list[tuple[str, str, str]]:
    """One (symbol, name, sector) per symbol, taken from its most recent row."""
    latest: dict[str, PriceRow] = {}
    for row in rows:
        if row.symbol not in latest or row.trade_date > latest[row.symbol].trade_date:
            latest[row.symbol] = row
    return [(r.symbol, r.name, r.sector) for r in latest.values()]


def write_rows(cur: psycopg.Cursor, rows: list[PriceRow]) -> WriteCounts:
    """Upserts instruments and prices. Call inside a transaction; it takes the import lock."""
    cur.execute("SELECT pg_advisory_xact_lock(%s)", (IMPORT_LOCK_KEY,))
    cur.executemany(
        """INSERT INTO instruments (symbol, name, sector) VALUES (%s, %s, %s)
           ON CONFLICT (symbol) DO UPDATE
             SET name = EXCLUDED.name, sector = EXCLUDED.sector, updated_at = now()
           WHERE (instruments.name, instruments.sector) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.sector)""",
        latest_instrument_details(rows),
    )
    if not rows:
        return WriteCounts(0, 0)

    counts = WriteCounts(0, 0)
    # The WHERE clause makes an unchanged row a no-op, so re-runs report 0 updates.
    cur.executemany(
        """INSERT INTO daily_prices (symbol, trade_date, open, high, low, close, volume)
           VALUES (%s, %s, %s, %s, %s, %s, %s)
           ON CONFLICT (symbol, trade_date) DO UPDATE
             SET open = EXCLUDED.open, high = EXCLUDED.high, low = EXCLUDED.low,
                 close = EXCLUDED.close, volume = EXCLUDED.volume, imported_at = now()
           WHERE (daily_prices.open, daily_prices.high, daily_prices.low, daily_prices.close, daily_prices.volume)
                 IS DISTINCT FROM (EXCLUDED.open, EXCLUDED.high, EXCLUDED.low, EXCLUDED.close, EXCLUDED.volume)
           RETURNING (xmax = 0) AS inserted""",
        [(r.symbol, r.trade_date, r.open, r.high, r.low, r.close, r.volume) for r in rows],
        returning=True,
    )
    while True:
        for (was_insert,) in cur.fetchall():
            if was_insert:
                counts.inserted += 1
            else:
                counts.updated += 1
        if not cur.nextset():
            break
    return counts


def result_columns(result: ParseResult, counts: WriteCounts) -> dict[str, object]:
    """The import_runs columns that describe an import's outcome."""
    return {
        "rows_read": result.rows_read,
        "rows_inserted": counts.inserted,
        "rows_updated": counts.updated,
        "rows_unchanged": len(result.rows) - counts.inserted - counts.updated,
        "rows_upserted": counts.inserted + counts.updated,
        "rows_skipped": len(result.skipped),
        "skipped": json.dumps([s.__dict__ for s in result.skipped]),
    }


def import_from_cli(conn: psycopg.Connection, source: str, result: ParseResult) -> WriteCounts:
    """Writes the rows and records the run, all in one transaction."""
    with conn.transaction(), conn.cursor() as cur:
        counts = write_rows(cur, result.rows)
        columns = result_columns(result, counts)
        cur.execute(
            """INSERT INTO import_runs
                 (source, trigger, status, file_name, finished_at, rows_read, rows_inserted, rows_updated,
                  rows_unchanged, rows_upserted, rows_skipped, skipped)
               VALUES (%(source)s, 'cli', 'succeeded', %(file_name)s, now(), %(rows_read)s, %(rows_inserted)s,
                       %(rows_updated)s, %(rows_unchanged)s, %(rows_upserted)s, %(rows_skipped)s, %(skipped)s)""",
            {"source": source, "file_name": Path(source).name, **columns},
        )
    return counts


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(message)s")
    source = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("PRICES_CSV", str(DEFAULT_SOURCE))
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        log.error("DATABASE_URL is not set")
        return 1

    log.info("reading %s", source)
    try:
        result = parse_csv(read_source(source))
    except CsvFormatError as error:
        log.error("%s", error)
        return 1
    for s in result.skipped:
        log.warning("skipped line %d (%s %s): %s", s.line, s.symbol or "?", s.date or "?", s.reason)

    try:
        with psycopg.connect(database_url, autocommit=True) as conn:
            counts = import_from_cli(conn, source, result)
    except psycopg.errors.UndefinedTable:
        log.error("database tables are missing; run the migrations first (cd api && npm run migrate)")
        return 1

    log.info(
        "done: %d rows read, %d inserted, %d updated, %d unchanged, %d skipped",
        result.rows_read, counts.inserted, counts.updated,
        len(result.rows) - counts.inserted - counts.updated, len(result.skipped),
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
