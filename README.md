# Waleed Trading Zone

A free, zero-latency, mobile-first trading position sizing and risk-management PWA (with future trade journal and analytics expansion), built for discretionary traders working alongside a broker web terminal.

**Production URL:** [https://waleed-trading-zone.vercel.app](https://waleed-trading-zone.vercel.app)

## Key Features & Principles

- **Zero cost**: Runs entirely on free tiers (Vercel Hobby, Neon free Postgres, free public FX/price feeds).
- **Zero perceived latency**: Risk math runs synchronously client-side on every keystroke (`~0 ms` calculate path, `< 16 ms` DOM updates), backed by IndexedDB (Dexie) and Service Worker offline caching.
- **Installable PWA**: Works offline and on airplane-mode reloads (`Add to Home Screen`, offline calculator & local catalog search).
- **Broker-agnostic verification**: Specs (`contractSize`, `pipSize`, `volumeStep`, limits, aliases) live inside swappable broker profiles (`VebsonFX` prefilled) and default to `verified=false` with `"verify spec"` badges until confirmed on `/specs`.
- **Cloud accounts & sync**: Works logged-out locally and syncs accounts, balance events, custom instruments, and broker profile overrides when signed in via Auth.js v5 (GitHub / Google OAuth).
- **Modular architecture**: Features live under `src/modules/` and register through `src/modules/registry.ts` with Zod-validated `/api/v1` endpoints documented at `/api/v1/openapi.json`.

## Tech Stack

- **Framework**: Next.js 15 (App Router, Turbopack) + TypeScript strict
- **UI**: Tailwind CSS v4 + shadcn/ui (dark-first, mobile-first `390px`)
- **Database & Auth**: Neon Postgres + Drizzle ORM + Auth.js v5
- **Local & Search**: Dexie (IndexedDB, lazy-loaded) + Fuse.js
- **PWA & Observability**: Custom Service Worker (`public/sw.js`), Web App Manifest (`src/app/manifest.ts`), Sentry-free structured JSON console logs, per-route rate limiting & CSP headers
- **Tests**: Vitest, Playwright (mobile Chromium E2E), GitHub Actions CI

## Getting Started (Local Development)

```bash
pnpm install
cp .env.example .env.local
# Fill DATABASE_URL and AUTH_SECRET in .env.local (optional OAuth keys)
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) (or `/calculator`, `/specs`, `/accounts`) in your browser.

## Environment Variables

See [`.env.example`](./.env.example):

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Optional | Public origin URL (e.g. `https://waleed-trading-zone.vercel.app`) |
| `DATABASE_URL` | Required for DB/auth | Pooled Neon Postgres connection string (`postgres://...` / `postgresql://...`) |
| `AUTH_SECRET` | Required for login | Random 32+ byte secret (`openssl rand -base64 32`) |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | Optional | GitHub OAuth app credentials for cross-device sync |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Optional | Google OAuth credentials for cross-device sync |
| `TWELVEDATA_KEY` | Optional | Optional free-tier Twelve Data market lookup fallback |
| `VERCEL_REGION` / `VERCEL_ENV` | Auto on Vercel | Deployment region/environment metadata (`sin1` configured in `vercel.json`) |

## Deploying to Vercel + Neon (Free Tier)

1. Create a free [Neon](https://neon.tech) Postgres project in the nearest region (e.g. Singapore) and copy the **pooled** connection string.
2. Import this GitHub repository into [Vercel](https://vercel.com) (Hobby tier, production branch `main`; `vercel.json` pins region `sin1` and daily `/api/v1/health` keep-alive cron).
3. Add `DATABASE_URL`, `AUTH_SECRET`, `NEXT_PUBLIC_APP_URL`, and OAuth credentials (`AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET`, optional `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`) in Vercel Project Environment Variables.
4. Apply database migrations & seed defaults against Neon:
   ```bash
   pnpm db:migrate
   pnpm db:seed
   ```
5. Push to `main` — GitHub Actions CI (`lint`, `typecheck`, `test`, `build`) runs automatically and Vercel auto-deploys to production.
6. Verify `/calculator`, `/specs`, `/accounts`, `/manifest.webmanifest`, and `/api/v1/health`.

## Available Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Start Next.js development server (Turbopack) |
| `pnpm build` | Build production bundle (`next build --turbopack`) |
| `pnpm start` | Start production Next.js server |
| `pnpm lint` | Run ESLint across the repository |
| `pnpm typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `pnpm test` | Run Vitest unit & route tests |
| `pnpm test:e2e` | Run Playwright mobile Chromium E2E tests |
| `pnpm format` / `pnpm format:check` | Format or verify Prettier formatting |
| `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:seed` | Generate/apply Drizzle migrations and seed bundled instruments |

## Project Documentation

- [`AGENT_MASTER_PROMPT.md`](./AGENT_MASTER_PROMPT.md) — Autonomous build rules
- [`docs/00_PROJECT_BRIEF.md`](./docs/00_PROJECT_BRIEF.md) — Product scope and constraints
- [`docs/01_ARCHITECTURE.md`](./docs/01_ARCHITECTURE.md) — Stack, zero-latency rule, module pattern
- [`docs/02_CALCULATION_SPEC.md`](./docs/02_CALCULATION_SPEC.md) — Math spec & golden cases
- [`docs/03_DATA_MODEL.md`](./docs/03_DATA_MODEL.md) — Postgres/Drizzle & local schema
- [`docs/04_API_SPEC.md`](./docs/04_API_SPEC.md) — Versioned REST API (`/api/v1`)
- [`docs/05_TASKS.md`](./docs/05_TASKS.md) — Task roadmap (`T01`–`T15`)
- [`docs/06_DEPLOYMENT.md`](./docs/06_DEPLOYMENT.md) — Free-tier production deployment guide
- [`docs/07_PROGRESS.md`](./docs/07_PROGRESS.md) — Completion & Lighthouse log
- [`docs/08_EXTENDING.md`](./docs/08_EXTENDING.md) — How to add a new feature module
