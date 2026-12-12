# API.MDCDEV.ME

Public read-only API aggregator at `https://api.mdcdev.me`. It proxies and normalizes several upstream services behind a single, cache-backed REST API — no authentication required for consumers. Currently in beta and subject to change.

## Modules

| Area | Base path | Notes |
| --- | --- | --- |
| Discord | `/v1/*`, `/v2/discord/*` | users (incl. `/users/:id/presence` via Lanyard), guilds, invites, applications, experiments |
| GitHub | `/v2/github/*` | users (`/repos`, `/orgs`, `/contributions` — contributions needs `GITHUB_TOKEN`), repositories (`/releases`, `/commits`, `/issues`, `/pulls`, `/readme`) |
| Twitter/X | `/v2/twitter/*` | users, tweets |
| SUNAT | `/v2/sunat/*` | RUC lookup (currently blocked upstream — see notes) |
| Perú | `/v2/peru/*` | IGP earthquakes, INDECI, Bomberos, INEI crime, cameras, BCRP (`/bcrp/exchange-rate`, `/bcrp/series/:code`), national holidays (`/feriados`), INEI ubigeo (`/ubigeo`), SENAMHI warnings & forecast (`/senamhi`) |
| PeruServer Trucky | `/v2/peruserver/trucky/*` | webhook ingest, live jobs, top-km, public companies |
| Avatar generator | `/v1/avatar-generator`, `/v2/avatar-generator` | PNG initials avatars |
| Toyhouse | `/v2/toyhouse/*` | requires `TOYHOUSE_COOKIES` (session cookie, no browser) — user profile + `/characters`, `/favorites`, `/stats`, `/art`, `/worlds`, `/comments`, `/bulletins` sub-routes under `/users/:username`, and `/characters/:id` (+ `/gallery`, `/comments`) |

## Requirements

- Node.js >= 20
- Optional: Redis (caching + rate-limit store), MySQL (Perú modules), Supabase (Trucky)

## Quick start

```bash
npm ci
cp .env.example .env   # fill in what you need
npm run dev            # nodemon, or: npm start
```

## Configuration

Every variable is documented in [`.env.example`](./.env.example). The important ones:

- `PORT` — listen port (default 3000)
- `REDIS_URL` — empty means the in-memory store is used
- `INTERNAL_API_KEY` — enables `x-api-key` rate-limit bypass and admin POSTs
- `TRUST_PROXY` — set correctly when running behind nginx/Cloudflare
- `BACKGROUND_JOBS_ENABLED=false` — run a web-only instance (no scrapers)
- `DISABLED_ROUTES` — comma-separated route names to unmount
- `OUTBOUND_HTTP_TIMEOUT_MS`, `SENTRY_DSN`, `RATE_LIMIT_ENABLED`

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | nodemon dev server |
| `npm start` | production server |
| `npm test` | unit + route tests (no network) |
| `npm run test:coverage` | tests with coverage report |
| `npm run lint` | eslint |
| `npm run smoke` | HTTP smoke checks (see `scripts/smoke.js`; envs: `SMOKE_BASE_URL`, `SMOKE_MODE`, `SMOKE_RATE_LIMIT`) |

## API documentation

The API serves its own bilingual OpenAPI 3.1 document: `GET /openapi.json` (default English) or `GET /openapi.json?lang=es` for Spanish. Spec source lives in `src/openapi/` (`paths/` per service, `examples/` captured responses); `test/openapi.test.js` fails if any registered route is undocumented.

## Testing

Tests never touch the network — `test/helpers/setup.js` loads first in every test file and `nock` blocks outbound HTTP. Modules destructured at require time (Perú DB/scrapers, Twitter service) are stubbed with `mock.method` before `createApp()`. See [AGENTS.md](./AGENTS.md) for the full conventions.

## Deployment

- Run behind nginx/Cloudflare and set `TRUST_PROXY` accordingly (rate limits and camera URLs depend on the real client IP/host).
- `GET /health` returns `{ status: "ok" }` for health checks.
- Graceful shutdown on SIGINT/SIGTERM (closes Redis, MySQL pools and scheduled jobs).
- Run a web-only replica with `BACKGROUND_JOBS_ENABLED=false`; keep scrapers on a single instance.
- SUNAT note: the upstream site sits behind a Cloudflare managed challenge, so `/v2/sunat/ruc/*` currently returns 404 for every RUC.

## Security notes

- Discord, GitHub, Twitter, SUNAT, avatar and Toyhouse routes are rate limited per client IP; a valid `x-api-key` (matching `INTERNAL_API_KEY`) bypasses it — keep it private.
- Admin POSTs (`/v2/peru/igp/earthquakes/update`, `/v2/peru/indeci/incidentes/deduplicate`) require `x-api-key`.
- Set `TRUCKY_WEBHOOK_SECRET` to require the Trucky webhook to present it (`x-webhook-secret` header or `?secret=`).
- 500 responses never expose internal error messages.

## Contact

If you have any questions or issues with API.mdcdev.me, please contact us at [me@mdcdev.me](mailto://me@mdcdev.me) or via [Discord MDC#0001](https://discord.com/users/1103388964485869609).
