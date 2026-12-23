"""
Processes an import job queued by the API.

The API stores an uploaded file in import_runs (status 'queued') and asks the worker
(app.py) to run it. Claiming the job is a conditional UPDATE, so a job is processed once
even if it is requested twice.
"""

from __future__ import annotations

import logging

import psycopg

from import_prices import CsvFormatError, parse_csv, result_columns, write_rows

log = logging.getLogger("importer.jobs")

SAVE_FAILED = "Saving the data failed. Nothing was changed. Please try again."


def run_job(conn: psycopg.Connection, job_id: int) -> str:
    """Runs one queued job and returns its final status. `conn` must be in autocommit mode."""
    claimed = conn.execute(
        "UPDATE import_runs SET status = 'running' WHERE id = %s AND status = 'queued' RETURNING payload",
        (job_id,),
    ).fetchone()
    if claimed is None:
        return "not-queued"  # unknown id, or already taken by another request

    try:
        result = parse_csv(claimed[0] or "")
    except CsvFormatError as error:
        fail(conn, job_id, str(error))
        return "failed"

    try:
        with conn.transaction(), conn.cursor() as cur:
            counts = write_rows(cur, result.rows)
            cur.execute(
                """UPDATE import_runs
                      SET status = 'succeeded', finished_at = now(),
                          rows_read = %(rows_read)s, rows_inserted = %(rows_inserted)s,
                          rows_updated = %(rows_updated)s, rows_unchanged = %(rows_unchanged)s,
                          rows_upserted = %(rows_upserted)s, rows_skipped = %(rows_skipped)s,
                          skipped = %(skipped)s::jsonb
                    WHERE id = %(id)s""",
                {"id": job_id, **result_columns(result, counts)},
            )
    except psycopg.Error:
        log.exception("import %s failed while saving", job_id)
        fail(conn, job_id, SAVE_FAILED)
        return "failed"

    log.info("import %s succeeded: %d rows read, %d skipped", job_id, result.rows_read, len(result.skipped))
    return "succeeded"


def fail(conn: psycopg.Connection, job_id: int, message: str) -> None:
    conn.execute(
        "UPDATE import_runs SET status = 'failed', error = %s, finished_at = now() WHERE id = %s",
        (message, job_id),
    )
