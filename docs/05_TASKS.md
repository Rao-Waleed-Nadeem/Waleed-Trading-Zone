# 05 — Task List (the agent executes the FIRST unchecked task each run)

Legend: `[ ]` todo · `[~]` in progress · `[x]` done. Dependencies in `needs:`.

- [x] **T01 — Repo bootstrap** (needs: none)
  Create/clone GitHub repo `Rao-Waleed-Nadeem/Waleed-Trading-Zone` (create via `gh repo create --public` if absent; ask owner to log in to `gh` if needed). Copy this docs pack + `data/` + `AGENT_MASTER_PROMPT.md` into it.
  Scaffold Next.js 15 + TS strict + Tailwind + shadcn/ui + pnpm + ESLint + Prettier + Vitest + `.env.example` + GitHub Actions CI (lint, typecheck, test).
  AC: `pnpm dev` runs; CI green on `main`; README with project summary.

- [x] **T02 — Deploy skeleton to Vercel** (needs: T01)
  Import repo into Vercel (Hobby), set production branch `main`, region closest to Pakistan (e.g. `bom1`/`sin1`). Add `/api/v1/health`.
  AC: public `https://…vercel.app` URL loads; `/api/v1/health` returns envelope; **report the URL to the owner**; push to main auto-deploys.

- [x] **T03 — Core HTTP layer** (needs: T01)
  `core/http`: envelope, error classes, `withHandler` (zod validation, error mapping, requestId, in-memory rate limit), `config/env.ts`. Module registry + `ModuleDescriptor` type + OpenAPI generator stub.
  AC: unit tests for envelope/errors; health route uses `withHandler`.

- [x] **T04 — Database (Neon + Drizzle)** (needs: T02, T03)
  Create free Neon project (nearest region), add `DATABASE_URL` to Vercel + `.env.local`. Implement schemas from `03_DATA_MODEL.md` (core tables + Auth.js tables, **not** journal yet), migrations, `pnpm db:seed` from `data/instruments.seed.json`.
  AC: migrations applied on Neon; seed idempotent; `/api/v1/health` reports db ok; Vercel cron (daily) pings health.

- [x] **T05 — Risk engine (pure)** (needs: T01)
  Implement `modules/risk-calculator/engine` exactly per `02_CALCULATION_SPEC.md` incl. FX helper, validation, warnings, decimal-safe lot rounding.
  AC: all 8 golden cases + ≥15 extra edge tests pass; engine imports nothing from React/Next/DB; benchmark: 100k calcs < 200 ms.

- [x] **T06 — Instrument catalog + local cache** (needs: T04, T05)
  `GET /instruments`, `GET /instruments/catalog` (etag), Dexie store hydrated from bundled seed JSON first (offline-first), then refreshed in background. Fuse.js instant search.
  AC: typing "xau" returns XAUUSD in < 5 ms from local cache with network off.

- [ ] **T07 — Calculator UI (core screen)** (needs: T05, T06)
  Build the calculator page per UX requirements: instrument picker, Entry/SL/TP, risk chips, % / $ toggle, big lot output, stats, warnings, copy button. Temporary manual account fields (balance, currency, leverage) stored in Dexie.
  AC: recalculates on each keystroke with no network; works at 390 px wide; Playwright smoke test fills inputs and asserts lot size for golden case 1.

- [ ] **T08 — FX rates & prices** (needs: T03, T07)
  `GET /fx/rates` (Frankfurter, cached 60 s), `GET /prices` (Yahoo chart w/ fallback; Binance WS direct in browser for crypto). Client FX cache in memory + IndexedDB, background refresh every 60 s, freshness indicator, manual FX override input.
  AC: JPY/EUR/GBP accounts compute correctly (golden cases 3 & 6); "Pull live price" fills entry; provider failure degrades gracefully with message.

- [ ] **T09 — Accounts (one-time setup) & auth** (needs: T04, T07)
  Auth.js v5 (GitHub/Google). Accounts module: create account wizard (name, currency, balance, leverage, default risk mode/value), edit inline from calculator, `balance_events`. Local-first with sync endpoint.
  AC: works logged-out (local) and logged-in (synced across devices); calculator pulls balance/risk from active account; mandatory inputs enforced (no lot output until all valid).

- [ ] **T10 — Instrument lookup & auto-add** (needs: T06, T08)
  Providers (Yahoo, Binance, optional Twelve Data), `POST /instruments/lookup`, `POST /instruments`, one-tap "Add", spec editor, `verified` badge. Typing an unknown symbol (e.g. "AAPL", "SOLUSD", "USDPKR") offers "Search online".
  AC: adding AAPL and SOLUSD works end-to-end on production and they are instantly usable offline afterwards; provider outage handled.

- [ ] **T11 — Broker profiles & spec verification** (needs: T09, T10)
  Broker profiles + per-profile overrides + "verify specs" screen (list instruments with edit-in-place for contract size/pip/lot step, mark verified). Prefill profile "VebsonFX".
  AC: switching profile changes lot calculation for the same instrument; unverified instruments show badge.

- [ ] **T12 — PWA & performance pass** (needs: T07)
  Installable PWA, offline calc, Lighthouse mobile perf ≥ 95, remove heavy deps, preload critical fonts, verify input-to-paint < 16 ms with Performance profile.
  AC: add-to-home-screen works; airplane-mode calc works; report Lighthouse scores in PROGRESS.

- [ ] **T13 — Hardening** (needs: T10)
  Rate limiting, CSP/security headers, error boundary, Sentry-free logging (console + Vercel logs), `.env.example` complete, README deploy docs, dependency audit.
  AC: no high-severity audit findings; all endpoints validated; docs updated.

- [ ] **T14 — Journal-ready schema & extension scaffolding** (needs: T09)
  Add `trades`, `tags`, `trade_tags`, `api_keys` tables + migrations, stub `modules/journal` and `modules/analytics` (descriptor only, feature-flagged off), `POST /risk/calculate` server mirror, `/api/v1/openapi.json` complete, event bus.
  AC: `docs/08_EXTENDING.md` written with a worked "how to add a module" example; adding a dummy module takes only a folder + 1 registry line (prove it in a test).

- [ ] **T15 — Save plan to journal (phase 2 starter)** (needs: T14)
  "Save plan" button on calculator → `planned` trade with `calc_snapshot`; simple trades list page; mark open/closed with exit price → P&L → balance event.
  AC: end-to-end on production.

### Backlog (only when owner asks)
Analytics dashboard (equity curve, win rate, R multiples), daily loss limit / max drawdown guard, position-size presets, session timer, screenshot upload (Vercel Blob free tier), CSV import from broker, Telegram alerts, multi-account compare, dark/light theme toggle, hotkeys.
