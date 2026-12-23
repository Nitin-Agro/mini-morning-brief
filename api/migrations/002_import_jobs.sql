-- Turn import_runs into a job table: uploads from the web app are queued, processed
-- in the background and polled for status. Runs of the Python CLI land here too.
ALTER TABLE import_runs
  ADD COLUMN status         TEXT NOT NULL DEFAULT 'succeeded'
                            CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  ADD COLUMN trigger        TEXT NOT NULL DEFAULT 'cli' CHECK (trigger IN ('cli', 'upload')),
  ADD COLUMN file_name      TEXT,
  ADD COLUMN rows_inserted  INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN rows_updated   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN rows_unchanged INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN error          TEXT,
  ADD COLUMN requested_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  -- The uploaded CSV, read by the Python import worker and kept for "Repair and re-import".
  ADD COLUMN payload        TEXT;

CREATE INDEX import_runs_started_at_idx ON import_runs (started_at DESC);
