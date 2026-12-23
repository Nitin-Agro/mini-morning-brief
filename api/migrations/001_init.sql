-- Market data: one row per instrument, one row per instrument per trading day.
CREATE TABLE instruments (
  symbol      TEXT PRIMARY KEY CHECK (symbol ~ '^[A-Z0-9&.-]{1,20}$'),
  name        TEXT NOT NULL CHECK (length(name) > 0),
  sector      TEXT NOT NULL CHECK (length(sector) > 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE daily_prices (
  symbol      TEXT NOT NULL REFERENCES instruments(symbol) ON DELETE CASCADE,
  trade_date  DATE NOT NULL,
  open        NUMERIC(14, 2) NOT NULL CHECK (open > 0),
  high        NUMERIC(14, 2) NOT NULL CHECK (high > 0),
  low         NUMERIC(14, 2) NOT NULL CHECK (low > 0),
  close       NUMERIC(14, 2) NOT NULL CHECK (close > 0),
  volume      BIGINT NOT NULL CHECK (volume >= 0),
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (symbol, trade_date),
  CHECK (high >= low),
  CHECK (open BETWEEN low AND high),
  CHECK (close BETWEEN low AND high)
);

-- The brief needs "latest date overall" and "last N days for a symbol".
-- The primary key already serves the per-symbol lookup; this serves the global one.
CREATE INDEX daily_prices_trade_date_idx ON daily_prices (trade_date);

-- Audit trail for the import job, so skipped rows are visible after the fact.
CREATE TABLE import_runs (
  id            BIGSERIAL PRIMARY KEY,
  source        TEXT NOT NULL,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at   TIMESTAMPTZ,
  rows_read     INTEGER NOT NULL DEFAULT 0,
  rows_upserted INTEGER NOT NULL DEFAULT 0,
  rows_skipped  INTEGER NOT NULL DEFAULT 0,
  skipped       JSONB NOT NULL DEFAULT '[]'::jsonb
);

-- Accounts and their watchlists.
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));

CREATE TABLE watchlist_items (
  user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  symbol    TEXT NOT NULL REFERENCES instruments(symbol) ON DELETE CASCADE,
  added_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, symbol)
);
