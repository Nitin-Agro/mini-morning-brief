# Mini Morning Brief

A small full-stack app that turns end-of-day stock data into a short, fact-only brief for the stocks on a watchlist. It reports numbers and rule-based flags. It never says buy, sell or hold, gives targets or makes predictions.

- **Live app:** https://mini-morning-brief-nydo.vercel.app
- **API docs (Swagger):** https://mini-morning-brief-h3vx.vercel.app/docs
- **NestJS API:** https://mini-morning-brief-h3vx.vercel.app (health: [`/health`](https://mini-morning-brief-h3vx.vercel.app/health))
- **Python import worker:** https://mini-morning-brief-psi.vercel.app (health: [`/health`](https://mini-morning-brief-psi.vercel.app/health))

| Part | Stack | Folder |
| --- | --- | --- |
| Data import (the only code that writes prices) | Python 3.13, psycopg 3, Flask worker + command line | [`importer/`](importer) |
| Import jobs and review sheet | NestJS job queue + Import page | [`api/src/imports/`](api/src/imports), [`web/src/components/import/`](web/src/components/import) |
| Brief engine + API | NestJS 12, TypeScript, `pg`, Swagger | [`api/`](api) |
| Web app | Next.js 16, React 19, Tailwind 4, shadcn/ui (Base UI), Motion, TanStack Query | [`web/`](web) |
| Database | PostgreSQL 17 (Neon in production) | [`api/migrations/`](api/migrations) |

---

## Run it locally

### One command (Docker)

```bash
docker compose up --build
```

This starts Postgres, runs the migrations, starts the API and starts the web app, with an **empty** database, so you can walk through the whole flow:

1. Open http://localhost:3000 and create an account (**Create an account** on the sign-in page). The brief says "No market data yet".
2. Go to **Import**, click **Download the sample file**, then drop it back in (or choose any CSV). It opens as an editable sheet with each bad cell marked and its reason shown. Fix or delete rows if you like, then click **Import**.
   The job is queued and runs in the background. Its own page shows the progress, the row counts and every skipped row with its reason. From there, **Repair and re-import** reopens the same file in the sheet.
3. Add stocks on **Watchlist**, then open **Brief**.
4. Import the same file again. The new job reports 0 new and 441 unchanged rows.

- Web app: http://localhost:3000
- API + Swagger: http://localhost:4000/docs

To load the data with the Python importer instead of the web app, run `docker compose --profile cli-import run --rm importer`. Its runs appear in the same import history, labelled "Python importer".

### Without Docker

You need Node 24+, Python 3.12+ and a Postgres database.

```bash
# 1. API: install, migrate, start (http://localhost:4000)
cd api
cp .env.example .env            # then set DATABASE_URL, JWT_SECRET and IMPORTER_SECRET
npm install
npm run migrate
npm run start:dev

# 2. Python import worker (http://localhost:5000), in another terminal.
#    Use the same DATABASE_URL and IMPORTER_SECRET as the API.
cd importer
pip install -r requirements.txt
DATABASE_URL=postgres://... IMPORTER_SECRET=... flask --app app run --port 5000
#    Or load the sample data straight from the command line:
DATABASE_URL=postgres://... python import_prices.py ../data/prices.csv

# 3. Web app (http://localhost:3000)
cd web
npm install
npm run dev                     # API_URL defaults to http://localhost:4000
```

### Tests

```bash
cd api && npm test                                   # brief engine, import hand-off (Vitest)
cd importer && python -m unittest discover -s tests  # row validation, duplicates, worker auth and jobs
```

GitHub Actions runs the type check, the tests and both builds on every push ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

---

## How it works

### 1. Import

All importing is done by one Python package, [`importer/`](importer). It is the only code that validates rows and writes prices, and it can be started in two ways:

- **From the web app, as a background job.**
  1. `POST /imports` (NestJS) takes the CSV upload, stores it in `import_runs` as a `queued` job and answers `202` straight away.
  2. The API then calls the **Python import worker** ([`importer/app.py`](importer/app.py), a small Flask service) with the job id, authenticated with a shared secret (`IMPORTER_SECRET`).
  3. The worker claims the job (a conditional `UPDATE`, so a job never runs twice), validates the rows, takes an advisory lock so two imports can't interleave, upserts everything in one transaction and writes the result back to the job.
  4. The web app polls `GET /imports/:id` until the job has `succeeded` or `failed`.
  - If the worker can't be reached, the API marks the job `failed` with a clear message. A job left `queued` or `running` for more than 5 minutes is also marked `failed`, so nothing stays "running" forever.
  - Web uploads keep their file in `import_runs.payload`, so `GET /imports/:id/file` can return it for **Repair and re-import**.
  - The NestJS side ([`api/src/imports/`](api/src/imports)) only queues jobs and reports on them. It never parses a row.
- **From the command line:** [`importer/import_prices.py`](importer/import_prices.py), for files outside the app, such as a scheduled overnight load. Its runs land in the same import history.

The database `CHECK` constraints are the final safeguard behind the importer.

**Review before import.** In the web app a chosen file opens first as a sheet at `/import/review`, so bad rows can be fixed before anything is written:
- While you edit, the browser previews the importer's rules ([`csv-sheet.ts`](web/src/lib/csv-sheet.ts)) and marks the exact cell that is wrong, so you can fix it as you type. This is only a preview: on import, the Python worker validates every row again and decides what is written.
- You can edit in the cell or in the formula bar, insert, duplicate, clear and delete rows (right-click a row), paste a block straight from Excel or Google Sheets, undo and redo, jump between problems, show problem rows only, and download the fixed CSV.
- Only the visible rows are rendered, so a 4 MB file stays responsive.

#### How the importer works

1. It reads the CSV from a path or a URL and checks that the header has every expected column.
2. It validates each row in [`validation.py`](importer/validation.py): a real `YYYY-MM-DD` date, a valid symbol, a non-empty name and sector, positive prices, a whole-number volume, `high ≥ low`, and open and close inside the day's range.
3. It resolves repeated `(symbol, date)` pairs (see below).
4. It writes everything in **one transaction**:
   - instruments are upserted;
   - prices use `INSERT … ON CONFLICT (symbol, trade_date) DO UPDATE … WHERE values differ`;
   - the run is recorded in `import_runs` (the queued job for an upload, a new row for the command line), including the full list of skipped rows as JSON.

**Running it twice creates no duplicates.** The primary key `(symbol, trade_date)` makes that impossible, and the conditional update means a second run reports `0 inserted, 0 updated, 441 unchanged`.

#### Bad rows in the sample file

| Line | Row | Problem | What happens |
| --- | --- | --- | --- |
| 145 | BHARATCHEM 2026-12-11 | `volume` is blank | Skipped. A valid row for the same day exists and is kept. |
| 153 | ALPHAENG 2026-11-04 | Exact copy of line 7 | Skipped as a duplicate. The first copy is kept. |
| 322 | CORALBANK 2026-13-01 | Month 13: not a real date | Skipped. |
| 395 | EVERGREENFMCG 2026-12-04 | `close = -5` and `high < low` | Skipped. A valid row for the same day exists and is kept. |

Result: 445 rows read, 441 imported, 4 skipped. Each skip is logged with its line number and reason, and stored in `import_runs.skipped`.

**Why skip instead of fixing?** A blank volume or a negative close can't be repaired without guessing, and a guessed number would flow straight into the facts and flags. The brief is meant to be strictly factual, so a missing day is safer than an invented one. The engine already handles gaps, because it works in *trading days per stock*.

**Conflicting duplicates.** If two *valid* rows disagree for the same stock and day, both are skipped and logged, because there is no way to know which one is right. This doesn't happen in the sample file, but it is tested.

### 2. Brief engine ([`api/src/brief/brief.engine.ts`](api/src/brief/brief.engine.ts))

The engine is pure functions with no database or framework code, so every rule can be unit-tested directly.

- **Window:** for each stock, the repository loads at most the last 21 bars on or before the brief date (the brief date plus the previous 20 trading days), using `row_number() OVER (PARTITION BY symbol …)`.
- **Facts:**
  - Close.
  - Day change % against the previous *trading* day's close.
  - Volume ratio = volume ÷ average volume of the previous 20 days.
  - 20-day high and low = highest and lowest close of the previous 20 days. The brief date is excluded.
- **Flags:**
  - Large move (critical): |change| ≥ 5%.
  - Notable move (caution): 2% ≤ |change| < 5%.
  - Volume spike (caution): ratio ≥ 2.0.
  - New 20-day high or low (info): close strictly above the high, or strictly below the low.
  - A stock can carry several flags.
- **Floating point:** values are normalised to 8 decimal places before a threshold comparison. That way an exact 2% move (100 → 102) is not read as 1.9999999…% and missed.
- **Not enough history:** fewer than 21 trading days up to the brief date gives "Not enough history", with no facts and no flags. HORIZONAUTO in the sample data has only 15 days.
- **No data:** a stock that didn't trade on the brief date is shown as such, with no flags.
- **Order:** highest flag level, then the size of the absolute day change, then the symbol (so equal cases always come out in the same order).
- **Sentence:** built from a template, for example: _"ALPHAENG closed at ₹1,412.71, up 3.20%, on 2.6 times its 20-day average volume, above its 20-day high of ₹1,385.55."_ No AI model is used. A test checks that sentences never contain advice words.

The numbers were cross-checked against an independent recalculation from the raw CSV, and ALPHAENG on 17 Dec matches the example in the brief exactly.

### 3. API ([`api/src`](api/src))

All endpoints are documented in Swagger at `/docs`. To try them there: call `POST /auth/register` or `POST /auth/login` first, and the session cookie is sent automatically on later requests.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/instruments?search=&page=&limit=` | Paginated. Includes the latest close and whether the stock is on your watchlist. |
| GET | `/watchlist?page=&limit=` | Paginated, newest first. |
| POST | `/watchlist` `{ "symbol": "ALPHAENG" }` | `201`. `404` for an unknown symbol, `409` if already added, `400` for a malformed symbol. |
| DELETE | `/watchlist/:symbol` | `204`. `404` if it isn't on the watchlist. |
| GET | `/brief?date=YYYY-MM-DD&level=&sector=&page=&limit=` | Defaults to the latest date. `level` and `sector` take comma-separated lists. `400` for a malformed or impossible date (`2026-02-30`). `404` for a date with no data, and the message names the available range. |
| GET | `/brief/dates` | Trading dates with data, for the date picker. |
| POST | `/imports` (multipart `file`) | `202` with a queued job. `400` if it isn't a CSV, `413` over 4 MB. |
| GET | `/imports?page=&limit=`, `/imports/:id` | Job history, and one job with every skipped row and its reason. |
| GET | `/imports/:id/file` | The CSV as uploaded, for repair. `404` for command-line imports, which don't store the file. |
| POST | `/auth/register`, `/auth/login`, `/auth/logout`; GET `/auth/me` | Session in an httpOnly cookie. |
| GET | `/health` | Liveness check plus a database ping. |

Every error has the same shape:

```json
{ "statusCode": 404, "error": "Not Found", "message": "Unknown symbol 'XYZ'. …", "path": "/watchlist", "timestamp": "…" }
```

Validation errors add a `details` array. Unexpected errors are logged on the server, and the client only gets a generic 500, so SQL and stack traces never leak.

The brief response also includes counts per flag level, a per-sector up/down summary, and the previous and next trading dates.

### 4. Web app ([`web/src`](web/src))

- **`/brief`:**
  - one card per stock, showing close, change, previous close, volume, volume ratio, 20-day average volume, and a 20-day range bar;
  - flags coloured by level, with each flag's written rule shown on hover or focus;
  - the template sentence;
  - "Data as of 17 Dec 2026" at the top;
  - previous and next trading-day buttons, plus a date picker in which only dates with data can be picked;
  - one card per stock, ranked by highest flag level and then the size of the move. Cards in the same row share row tracks (CSS subgrid), so prices, facts and sentences line up across the row;
  - **Flag level** and **Sector** multi-select dropdowns. They are faceted: each one's counts reflect the other filter, so it never offers an empty choice. The filtering runs on the API (`level=critical,caution&sector=Banking,IT`), so it works across pages and the URL can be shared. Each sector also shows how many of its stocks rose and fell;
  - a one-line sector summary, and pagination.
- **`/import`:** drag-and-drop upload, a sample file to download, and paginated history of web and command-line runs. Each step has its own page with a breadcrumb and a back button:
  - `/import/review` is the editable sheet;
  - `/import/:id` shows the job's live progress, row counts and skipped rows.
- **`/watchlist`:**
  - add a stock through a search dialog (server-side search with infinite scroll);
  - remove a stock with an optimistic update and an **Undo** toast;
  - pagination.
- **States:** skeleton loading, empty states, error states with retry, a distinct "no brief for that date" state, an offline message, and an expired session that redirects to sign-in and returns you afterwards.
- **Mobile:** single-column cards, compact navigation, tap targets sized for touch. Tested at 390 px wide.
- **Lazy loading:** the calendar and the add-stock dialog (with cmdk) are loaded with `next/dynamic` only when first opened.

---

## Key decisions

**Accounts, although the spec allows a single user.** I added sign-in so each user has their own watchlist and so the API's auth model is real.

**Auth and security:**
- Passwords are hashed with Node's built-in **scrypt** (memory-hard, no native add-on) and compared in constant time. An unknown email still runs a dummy hash, so response time doesn't reveal which emails exist.
- The JWT (HS256) is stored in an **httpOnly, SameSite=Lax, Secure** (in production) cookie, so page scripts can't read it and cross-site form posts can't use it. The secret must be at least 32 characters, or the API refuses to start.
- The browser only ever calls `/api/*` on the web app's own domain; Next.js rewrites those calls to the API. This keeps the cookie first-party, so browsers that block third-party cookies still work, and CORS stays closed.
- Other protections:
  - security headers on both apps;
  - rate limiting (300 requests/min overall, 10/min on login and register);
  - DTO whitelisting that rejects unknown fields;
  - every query parameterised;
  - LIKE wildcards escaped in search;
  - the `?next=` redirect limited to same-site paths.
- The Python import worker is reachable on the internet, but every call except `/health` must carry the shared `IMPORTER_SECRET` (compared in constant time). It refuses everything if that secret is missing or shorter than 32 characters. The requests carry only a job id, never data.
- No secrets are in the repository; see `.env.example`.

**Plain SQL with `pg` instead of an ORM.** The brief query relies on a window function, and the schema is small. Plain SQL keeps every query visible and easy to explain. Migrations are plain `.sql` files applied by a ~50-line runner ([`api/scripts/migrate.ts`](api/scripts/migrate.ts)). It records what has run in `schema_migrations`, runs each file in a transaction, and takes an advisory lock so two instances starting together can't both migrate.

**Database constraints back up the importer.** `CHECK (high >= low)`, `CHECK (close BETWEEN low AND high)`, positive prices and so on mean bad data is rejected even if someone loads it outside the importer.

**The brief is computed on request, not stored.** With at most 50 stocks × 21 bars, it takes milliseconds. Storing briefs would mean cache invalidation every time the watchlist or the data changes. The client caches responses with TanStack Query and refetches only what a watchlist change affects.

**Design.** A clean product look: Inter throughout with tabular numbers, one blue brand colour, and status colours (red, amber, teal, green) used only for flags and price moves. Each piece of information appears once on a screen.

Motion follows a few rules:
- custom ease-out curves, under 300 ms;
- staggered card entrances;
- a scale-on-press effect on buttons;
- exits faster than entrances;
- a short blur while one date's cards change to the next;
- hover effects only on devices with a mouse;
- `prefers-reduced-motion` respected throughout.

---

## Deploying (Vercel + Neon)

Three Vercel projects from the same repo, one per folder, plus a Neon database.

1. **Database:** create a free Neon Postgres project and copy its connection string (it includes `sslmode=require`).
2. **Schema, from your machine:**
   ```bash
   cd api && DATABASE_URL="<neon url>" npm run migrate
   ```
3. **Secrets:** generate two different values, for example with `openssl rand -base64 48`: one for `JWT_SECRET`, one for `IMPORTER_SECRET`.
4. **Import worker on Vercel (Python):**
   - Import the repo and set **Root Directory** to `importer`. Vercel detects Flask from `app.py`.
   - Environment variables: `DATABASE_URL`, `IMPORTER_SECRET`.
   - Check `https://<worker>.vercel.app/health` returns `{"status":"ok"}`.
5. **API on Vercel:**
   - Import the repo again with **Root Directory** set to `api`. Vercel detects NestJS from `src/main.ts`.
   - Environment variables: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=production`, `IMPORTER_URL=<worker URL>`, `IMPORTER_SECRET` (the same value as the worker), `CORS_ORIGINS=<web URL>`.
6. **Web app on Vercel:** import the repo a third time with **Root Directory** set to `web`. Set `API_URL=<API URL>`, then deploy.
7. **Load the data:** upload `data/prices.csv` on the live site's **Import** page. Or, from your machine:
   `cd importer && DATABASE_URL="<neon url>" python import_prices.py ../data/prices.csv`.

Pushing to `main` redeploys all three projects automatically.

---

## What I would improve with more time

- **End-to-end tests:** Playwright tests for the main flow in CI. I checked it by hand at desktop and phone sizes, but it isn't automated yet.
- **API integration tests:** run the controllers against a throwaway Postgres (Testcontainers). Right now only the engine and the importer have automated tests.
- **Refresh tokens:** rotation plus a server-side session table, so a session can be revoked before it expires. Today, signing out clears the cookie, but a copied token stays valid until it expires (24 hours).
- **Shared rate-limit store:** back the rate limiter ([`rate-limit.ts`](api/src/common/rate-limit.ts)) with Redis, because its in-memory counts are per instance on serverless. Also, because the web app proxies to the API, the API may see the proxy's IP rather than each user's, so limits would need to be keyed per user.
- **Brief history:** store a snapshot of each day's brief, so it can be audited even after the source data is corrected.
- **Scheduled import:** a cron job that picks up a new file each evening, with alerts when the number of skipped rows jumps.

## Time spent

_<fill in: roughly N hours>_
