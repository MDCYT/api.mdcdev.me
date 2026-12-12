# AGENTS.md

## Commands

```bash
npm ci                  # install (CI)
npm run dev             # nodemon dev server
npm start               # production server
npm test                # unit + route tests
npm run test:coverage   # tests with coverage
npm run lint            # eslint (must be 0 errors)
npm run smoke           # HTTP smoke checks against a running instance
```

## Testing rules

- Tests never touch the network. Every test file requires `./helpers/setup.js` (or `../helpers/setup`) **first** — it sets `NODE_ENV=test`, disables rate limits/jobs, and installs `nock.disableNetConnect()`.
- For modules whose functions are destructured at require time (Peru `*-db.js`, `igp-scraper`, `indeci-client`, `inei-crime-db`, Twitter `service.js`), stub exports with `node:test`'s `mock.method(module, 'fn', impl)` **before** calling `createApp()`.
- `nock` cannot intercept undici `fetch`; mock `globalThis.fetch` for fetch-based code (github client, trucky webhook), use nock for axios.
- Remember `setup.js` strips `SUPABASE_*`/secret env vars at load — set test env vars after requiring setup, before `createApp()`.

## Conventions

- CommonJS, relative `require`s (`require('../utils/...')`) — no `__basedir` or globals.
- `RateLimit(minutes, max, name)` — the `name` argument is required and must be unique per limiter.
- Background work only via `src/utils/scheduler.js` (`scheduleJob`, `scheduleOnce`) — never raw `setInterval` in routes; respect `BACKGROUND_JOBS_ENABLED`.
- Resources register cleanup with `src/utils/lifecycle.js` (`onShutdown`) — Redis clients, MySQL pools, browser connections.
- Errors go through `statusCodeHandler({ statusCode }, res)` / `{ message, code }` — never leak `error.message` in 500 responses.
- Express 5 path syntax: optional segments use `{:ext}`, wildcards via RegExp routes.
- Do not build outbound URLs from `req.get('host')`/`req.protocol` (SSRF) — the static test `test/routes/no-self-http.test.js` enforces this.
- Minimal diffs; keep existing response shapes/field names; comments only where the surrounding style has them.
- Every new route must be added to `src/openapi/paths/*` (bilingual `{en, es}` descriptions) — `test/openapi.test.js` enforces coverage; re-run `node scripts/capture-openapi-examples.js` against a local server to refresh response examples.

## Running locally against real services

Load `.env` but override for safety (dotenv does not override already-set vars):

```bash
NODE_ENV=development REDIS_URL= SENTRY_DSN= \
BACKGROUND_JOBS_ENABLED=false DISABLED_ROUTES=toyhouse \
PORT=4310 node src/app.js
```

Confirm the startup log shows the in-memory store message and `deshabilitado` for every job. Then:

```bash
SMOKE_MODE=local npm run smoke          # full check suite
SMOKE_MODE=local SMOKE_RATE_LIMIT=1 npm run smoke   # plus rate-limit burst
SMOKE_BASE_URL=https://api.mdcdev.me SMOKE_MODE=remote npm run smoke  # GET/OPTIONS only
```
