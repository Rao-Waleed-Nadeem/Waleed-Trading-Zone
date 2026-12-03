# Waleed Trading Zone

A free, ultra-fast, mobile-first trading position sizing and risk-management calculator (with future trade journal and analytics expansion), built for discretionary traders working alongside a broker web terminal.

## Key Principles

- **Zero cost**: Built exclusively on free tiers (Vercel Hobby, Neon free Postgres, free public price/FX APIs).
- **Zero perceived latency**: Risk calculations run synchronously on the client on every keystroke, backed by local caching (IndexedDB) and offline-first support.
- **Broker-agnostic**: Instrument specifications (`contractSize`, `pipSize`, `volumeStep`, etc.) live in swappable broker profiles and default to `verified=false` until confirmed against your broker terminal.
- **Modular architecture**: Features live under `src/modules/` and register through `src/modules/registry.ts` with Zod-validated `/api/v1` endpoints.

## Tech Stack

- **Framework**: Next.js 15 (App Router) + TypeScript (strict)
- **Styling & UI**: Tailwind CSS v4 + shadcn/ui (dark theme by default, mobile-first)
- **Package Manager**: pnpm
- **Testing & Quality**: Vitest, ESLint, Prettier, GitHub Actions CI
- **Planned Data & Auth (upcoming tasks)**: Neon Postgres + Drizzle ORM, Auth.js v5, Dexie (IndexedDB), Fuse.js

## Getting Started

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Available Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Start the Next.js development server (Turbopack) |
| `pnpm build` | Build the production bundle |
| `pnpm start` | Start the production server |
| `pnpm lint` | Run ESLint across the repository |
| `pnpm typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `pnpm test` | Run Vitest unit tests |
| `pnpm format:check` | Check Prettier formatting |

## Project Documentation

- [`AGENT_MASTER_PROMPT.md`](./AGENT_MASTER_PROMPT.md) — Autonomous build loop & rules
- [`docs/00_PROJECT_BRIEF.md`](./docs/00_PROJECT_BRIEF.md) — Product scope and constraints
- [`docs/01_ARCHITECTURE.md`](./docs/01_ARCHITECTURE.md) — Stack, zero-latency design, module contract
- [`docs/02_CALCULATION_SPEC.md`](./docs/02_CALCULATION_SPEC.md) — Risk math formulas and golden test cases
- [`docs/03_DATA_MODEL.md`](./docs/03_DATA_MODEL.md) — Postgres/Drizzle & local sync schema
- [`docs/04_API_SPEC.md`](./docs/04_API_SPEC.md) — Versioned REST API (`/api/v1`)
- [`docs/05_TASKS.md`](./docs/05_TASKS.md) — Ordered implementation roadmap (`T01`–`T15`)
- [`docs/06_DEPLOYMENT.md`](./docs/06_DEPLOYMENT.md) — Free-tier production deployment guide
- [`docs/07_PROGRESS.md`](./docs/07_PROGRESS.md) — Task completion log
- [`data/instruments.seed.json`](./data/instruments.seed.json) — Default seed instruments (unverified defaults)

## Important Notes

- Seeded instrument specifications in `data/instruments.seed.json` are industry-typical defaults and **not confirmed for VebsonFX**. Always verify specs against your broker's symbol specification.
- Free market data sources (Yahoo Finance, Frankfurter, Binance) are best-effort convenience feeds; risk calculations never block on live prices.
- Vercel Hobby is strictly for personal, non-commercial use.
