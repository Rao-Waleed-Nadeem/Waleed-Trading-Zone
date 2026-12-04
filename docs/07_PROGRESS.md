# 07 — Progress Log (agent appends one entry per completed task; newest at bottom)

Format:
`## YYYY-MM-DD — T## — Title` · what changed · live URL (if any) · decisions made · known issues / owner actions needed

## Open owner actions
- Confirm broker symbol specs (contract size, pip size, lot step) from the VebsonFX terminal's symbol specification, then mark them verified in the app (task T11).

---
## 2026-12-03 — T01 — Repo bootstrap
- **What changed**: Initialized `main` branch and pushed to `https://github.com/Rao-Waleed-Nadeem/Waleed-Trading-Zone`. Scaffolded Next.js `15.5.29` (App Router) with strict TypeScript (`noUncheckedIndexedAccess`, `forceConsistentCasingInFileNames`), Tailwind CSS v4, `shadcn/ui` (`radix-nova` preset + `Button`), `pnpm@12.26.0`, ESLint + `eslint-config-prettier`, Prettier, Vitest (`src/lib/utils.test.ts`), `.env.example`, project `README.md`, and GitHub Actions CI (`.github/workflows/ci.yml` running `format:check`, `lint`, `typecheck`, `test`, and `build`). Configured dark-first mobile layout with Geist fonts in `src/app/layout.tsx` and verified `pnpm dev` in the browser at `390×844` (0 console errors).
- **Live URL**: none yet (Vercel deploy is T02).
- **Decisions made**:
  - Pinned Next.js to `15.5.29` (latest 15.x release) to match `docs/01_ARCHITECTURE.md` and `docs/05_TASKS.md`.
  - Upgraded `@types/node` to `^24` to satisfy `vitest@5.1.2` peer requirements and match Node 24.
  - Enabled `noUncheckedIndexedAccess` and `forceConsistentCasingInFileNames` in `tsconfig.json`, and placed Geist font CSS variables on `<html>` so `font-sans` applies across `html`, `body`, and headings.
  - Created `vitest.config.mts` so Vitest loads ESM cleanly without CJS config warnings.
- **Known issues / owner actions needed**: None for T01 (`CI` green on `main`: run `47154689507`). For T02, Vercel Hobby sign-in / project import will be needed if not already connected.

## 2026-12-03 — T02 — Deploy skeleton to Vercel
- **What changed**: Added `vercel.json` pinning serverless functions to `"sin1"` (Singapore, nearest region to Pakistan on Vercel Hobby) and created `src/app/api/v1/health/route.ts` (`GET /api/v1/health`) with unit test `src/app/api/v1/health/route.test.ts` returning the standard `{ ok, data, meta }` envelope (`status`, `version`, `region`, `timestamp`, `requestId`, `cached`). Imported `Rao-Waleed-Nadeem/Waleed-Trading-Zone` into Vercel Hobby with production branch `main`.
- **Live URL**: `https://waleed-trading-zone.vercel.app` (verified `/` renders in dark mode and `/api/v1/health` returns `region: "sin1"` with HTTP 200).
- **Decisions made**:
  - Chose `"sin1"` (Singapore) in `vercel.json` so function execution aligns with Neon free-tier Singapore (`ap-southeast-1`) in T04 while staying within Vercel Hobby's single-region limit.
  - Kept `/api/v1/health` as a minimal standard-envelope route handler in T02; it will be migrated onto `withHandler()` in T03 and connected to Neon DB ping in T04.
- **Known issues / owner actions needed**: None for T02. Remember to add `NEXT_PUBLIC_APP_URL=https://waleed-trading-zone.vercel.app` and `DATABASE_URL` to Vercel env vars during T04.

## 2026-12-03 — T03 — Core HTTP layer
- **What changed**: Installed `zod@4.6.7`. Implemented Zod-validated environment configuration in `src/core/config/env.ts`, standard HTTP error hierarchy + error mapper in `src/core/http/errors.ts`, standard `{ ok, data/error, meta }` response envelope helpers in `src/core/http/envelope.ts`, bounded in-memory rate limiter in `src/core/http/rateLimit.ts`, `withHandler` route wrapper in `src/core/http/withHandler.ts`, `ModuleDescriptor` & module registry in `src/modules/{types.ts,registry.ts}`, and OpenAPI 3.1.0 generator stub in `src/core/http/openapi.ts` with `GET /api/v1/openapi.json` (`src/app/api/v1/openapi.json/route.ts`). Migrated `GET /api/v1/health` onto `withHandler` and added 27 new unit tests across `env`, `errors`, `envelope`, `rateLimit`, `withHandler`, `openapi`, `registry`, and `health` (30 total tests passing).
- **Live URL**: `https://waleed-trading-zone.vercel.app` (will auto-deploy `/api/v1/health` and `/api/v1/openapi.json` on push).
- **Decisions made**:
  - Kept optional env vars (`DATABASE_URL`, `AUTH_SECRET`, OAuth keys, `TWELVEDATA_KEY`) optional and empty-string-tolerant in `env.ts` until T04/T09 require them, while still validating malformed values when provided.
  - Added `meta.requestId` (and `X-Request-Id` header) on both success and failure envelopes to satisfy both `01_ARCHITECTURE.md` and `04_API_SPEC.md`.
  - Used Zod v4's native `z.toJSONSchema(..., { unrepresentable: "any" })` for the OpenAPI 3.1.0 generator stub with zero extra OpenAPI dependencies.
  - Served raw OpenAPI JSON at `/api/v1/openapi.json` through `withHandler` (returning `NextResponse.json` directly so OpenAPI clients work while still applying `X-Request-Id`, rate limiting, and error mapping).
- **Known issues / owner actions needed**: None.

## 2026-12-03 — T04 — Database (Neon + Drizzle)
- **What changed**: Installed `drizzle-orm@0.45.4`, `@neondatabase/serverless@1.2.2`, `drizzle-kit@0.31.11`, `tsx@4.23.15`, and `dotenv@18.0.10` (with `esbuild` approved in `pnpm-workspace.yaml`). Created Drizzle schemas in `src/core/db/schema/` (`auth.ts`, `instruments.ts`, `accounts.ts`, `index.ts`) covering Auth.js tables (`users`, `accounts_oauth`, `sessions`, `verification_tokens`) and core tables (`broker_profiles`, `instruments` with `lower(symbol)` + `pg_trgm` GIN index, `instrument_overrides`, `trading_accounts`, `balance_events`), omitting journal tables until T14. Added DB client + `pingDatabase()` in `src/core/db/client.ts`, `drizzle.config.ts`, migrations (`0000_extensions.sql`, `0001_core_tables.sql`), idempotent `pnpm db:seed` (`src/core/db/seed.ts`, `seedInstruments.ts`), unit tests (`client.test.ts`, `seedInstruments.test.ts`), `db` ping in `/api/v1/health`, and daily Vercel cron (`0 4 * * *`) in `vercel.json`. Provisioned free Neon project `waleed-trading-zone` (`rapid-night-56896816`, Postgres 18, AWS Singapore `ap-southeast-1`), applied migrations, ran `pnpm db:seed` twice (60 instruments, idempotent), and added `DATABASE_URL` (pooled) + `NEXT_PUBLIC_APP_URL` to `.env.local` and Vercel (Production + Preview).
- **Live URL**: `https://waleed-trading-zone.vercel.app` (`/api/v1/health` reports `db.status: "ok"`).
- **Decisions made**:
  - Created `0000_extensions.sql` (`CREATE EXTENSION IF NOT EXISTS pg_trgm;`) as a separate custom migration before `0001_core_tables.sql` so Drizzle migrations create the `gin_trgm_ops` index cleanly on fresh databases.
  - Made `seedInstruments` omit overwriting `verified` on conflict update so future owner-verified flags survive re-seeding, while keeping `data/instruments.seed.json` nullable fields (`.nullish()`) aligned with seed data.
  - Set Vercel cron schedule to `0 4 * * *` (04:00 UTC daily) to keep Neon warm and comply with Vercel Hobby's once-per-day cron limit.
- **Known issues / owner actions needed**: None for T04. Remember to still verify VebsonFX symbol specs in T11.

## 2026-12-03 — T05 — Risk engine (pure)
- **What changed**: Installed `decimal.js-light@2.5.1`. Implemented the pure synchronous risk calculation engine under `src/modules/risk-calculator/engine/` (`types.ts`, `fx.ts`, `validate.ts`, `calculate.ts`, `index.ts`) strictly per `docs/02_CALCULATION_SPEC.md`: input validation, LONG/SHORT auto-detection (`INVALID_LEVELS`), USD-based `createFxLookup` with `USDT` parity & manual overrides (`FX_UNAVAILABLE`), decimal-safe lot-step rounding (`roundLotsToStep`), volumeMin/volumeMax clamping (`BELOW_MIN_LOT`, `CLAMPED_MAX_LOT`), margin & leverageCap checks (`MARGIN_EXCEEDS_BALANCE`, `LOW_FREE_MARGIN`), `HIGH_RISK`, `RR_BELOW_1`, `STALE_FX`, and `pipUnitLabel` (`pips` vs `points`). Added 28 unit tests across `fx.test.ts` and `calculate.test.ts` covering all 8 golden cases, 14+ edge/validation cases, a purity assertion (zero imports from React/Next/DB/Zod), and a 100k calculation benchmark (`73.35 ms` < `200 ms`).
- **Live URL**: `https://waleed-trading-zone.vercel.app` (pure engine only; calculator UI comes in T07).
- **Decisions made**:
  - Cached step metadata (`decimal.js-light` `dp`, integer scale `10^dp`) per `volumeStep` with an integer division fast-path (`steps * intStep / scale`, verified identical to `Decimal.mul(steps).toNumber()` and falling back to `Decimal` for >8 decimals or large integers) plus epsilon guard (`1e-12`) so Golden Case 3 (`USDJPY` `0.029999999999999995 -> 0.03`) and `100k` calcs (< 80 ms) both pass reliably.
  - Emitted `MARGIN_EXCEEDS_BALANCE` and `LOW_FREE_MARGIN` mutually exclusively (`margin > balance` vs `margin > 50% balance`) and used `1 - 1e-9` epsilon guard on `RR_BELOW_1` so exact 1:1 levels never trigger false warnings from float subtraction.
- **Known issues / owner actions needed**: None.

## 2026-12-03 — T06 — Instrument catalog + local cache
- **What changed**: Installed `dexie@4.4.7`, `fuse.js@7.5.0`, and `fake-indexeddb@6.2.8`. Implemented the `instruments` module (`src/modules/instruments/`): types, Zod schemas, bundled seed loader (`seed.ts`), pre-indexed Fuse.js + exact/prefix searcher (`search.ts`), Dexie offline-first database (`src/core/storage/localDb.ts`), client `catalogStore` with ETag background refresh & graceful offline fallback (`client/catalogStore.ts`), server Postgres `pg_trgm` query & deterministic ETag catalog service (`server/catalogService.ts`), and registered `instrumentsModule` in `src/modules/registry.ts`. Added `GET /api/v1/instruments` and `GET /api/v1/instruments/catalog` (`ETag` + `304 Not Modified` + `s-maxage=3600`) and 11 new tests (`search.test.ts`, `catalogStore.test.ts`, `catalogService.test.ts`, route tests).
- **Live URL**: `https://waleed-trading-zone.vercel.app` (`/api/v1/instruments`, `/api/v1/instruments/catalog`, `/api/v1/openapi.json`).
- **Decisions made**:
  - Hydrated `catalogStore` synchronously from `BUNDLED_SEED_INSTRUMENTS` at startup (`t = 0`), then asynchronously from Dexie, then via background ETag refresh so search (`"xau"` -> `XAUUSD` in `1.251 ms` < `5 ms`) works immediately with network off.
  - Used a pre-built `InstrumentSearchIndex` with exact/prefix boost ahead of Fuse.js fuzzy results so keystroke filtering avoids rebuilding indexes and stays sub-5ms.
  - Kept `localDb.ts` SSR-safe (`typeof indexedDB === "undefined"` guard) and used strong 16-char SHA-256 ETags (`"<hash>"`) with `If-None-Match` (`304`) support.
- **Known issues / owner actions needed**: None. (Also fast-pathed 3-char currency normalization and validation allocation in `src/modules/risk-calculator/engine/` after observing parallel Vitest CPU contention pushing the 100k benchmark above 200 ms.)

## 2026-12-04 — T07 — Calculator UI (core screen)
- **What changed**: Installed `@playwright/test@1.65.2` + `shadcn/ui` primitives (`input`, `label`, `badge`, `dialog`). Built the mobile-first, dark-theme calculator screen under `src/modules/risk-calculator/ui/` (`CalculatorScreen.tsx`, `InstrumentPicker.tsx`, `parseNumber.ts`, `calculatorStorage.ts`), registered `riskCalculatorModule` (`src/modules/risk-calculator/index.ts`) in `src/modules/registry.ts`, and wired both `/` (`src/app/page.tsx`) and `/calculator` (`src/app/(app)/calculator/page.tsx`). Implemented keystroke-synchronous calculations (`calculateRisk`), comma-decimal & paste-friendly numeric inputs (`inputmode="decimal"`, `Enter` advancing focus), `%`/`$` toggle + risk chips (`0.25%`/`0.5%`/`1%`/`2%`), big `LOT SIZE` readout + `Copy` button, inline errors/warnings + manual FX fallback input, `"verify spec"` badge, Dexie persistence for temporary manual account fields + last instrument + per-instrument levels, unit tests (`parseNumber.test.ts`, `calculatorStorage.test.ts`), and Playwright E2E smoke test (`playwright.config.ts`, `tests/e2e/calculator.spec.ts`) covering Golden Case 1 offline at `390×844`.
- **Live URL**: `https://waleed-trading-zone.vercel.app` (both `/` and `/calculator`).
- **Decisions made**:
  - Rendered `<CalculatorScreen />` directly on both `/` and `/calculator` so visiting the root URL opens the calculator with zero redirect latency while still supporting `/calculator`.
  - Kept UI exports out of `src/modules/risk-calculator/index.ts` so `src/modules/registry.ts` and server API routes never import `"use client"` JSX modules.
  - Guarded async Dexie hydration with per-section `dirtyRef` flags so fast initial typing or test automation never gets overwritten by background IndexedDB reads.
- **Known issues / owner actions needed**: None for T07. Live FX rate fetching (`GET /fx/rates`) and live price pull are next in T08 (meanwhile, cross-currency pairs prompt for an inline manual rate).

## 2026-12-04 — T08 Complete (FX rates, live price providers & client FX cache)
- **What was built**:
  - **Resilience utilities** (`src/modules/prices/resilience.ts` + `resilience.test.ts`): shared `CircuitBreaker` (3 failures → open 60 s, half-open recovery), `fetchWithTimeoutAndRetry` (4 s timeout, 1 retry on 429/5xx/network errors), and `TtlMemoryCache`.
  - **Server FX & Price endpoints + OpenAPI module**:
    - `GET /api/v1/fx/rates` (`src/modules/prices/providers/frankfurter.ts`, `openErApi.ts`, `server/fxService.ts`, `src/app/api/v1/fx/rates/route.ts`): USD-based FX conversion rates cached 60 s in memory and at the edge (`Cache-Control: public, s-maxage=60, stale-while-revalidate=30`) with Frankfurter primary + Open ER API fallback chain.
    - `GET /api/v1/prices` (`src/modules/prices/providers/symbolMap.ts`, `yahoo.ts`, `binance.ts`, `twelvedata.ts`, `server/priceService.ts`, `src/app/api/v1/prices/route.ts`): multi-symbol price quote endpoint cached 5 s (`Cache-Control: public, s-maxage=5, stale-while-revalidate=10`) using Yahoo Finance chart primary with Binance REST and optional Twelve Data fallbacks, mapped cleanly to `502 PROVIDER_UNAVAILABLE` on total upstream failure.
    - Registered `pricesModule` in `src/modules/prices/index.ts` and `src/modules/registry.ts` (included in `/api/v1/openapi.json`).
  - **Client FX store & live price controls** (`src/modules/prices/client/fxStore.ts`, `freshness.ts`, `livePrice.ts`, and `src/modules/risk-calculator/ui/CalculatorScreen.tsx`):
    - Synchronous memory + Dexie IndexedDB (`kv` `"fx:rates"` & `"fx:overrides"`) FX cache with 60 s background refresh, clickable FX freshness badge (`FX ... ago` / `FX Offline`), `STALE_FX` age calculation, and persistent manual FX override panel with pair-direction toggle (`⇄`, e.g., `JPY/USD ↔ USD/JPY`).
    - Explicit `"Pull live price"` button next to Entry Price (never auto-overwrites user-typed inputs), direct browser Binance miniTicker WebSocket subscription for crypto pairs (`binanceSymbol`), USDT 1:1 parity indicator, and graceful provider error messages.
  - **E2E coverage** (`tests/e2e/calculator.spec.ts`): verified Golden Cases 1, 3 (`USDJPY` 0.03), and 6 (`EURUSD` on `EUR` 0.02), `GBP` conversion, manual FX override + pair flip (`USD/JPY = 150`), `"Pull live price"`, and provider failure degradation on mobile (`390x844`).
- **Checks passing**: `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (27 files, 105 tests), `pnpm build`, and `pnpm test:e2e` (3 Playwright mobile tests).
- **Decisions made**:
  - Ordered server crypto price fallback as `Yahoo -> Binance -> TwelveData` because Binance REST API can return HTTP `451` from US serverless regions, while browser clients stream crypto ticks directly via Binance WebSocket and fall back cleanly to `/api/v1/prices`.
  - Classified upstream `404` / symbol-not-found errors separately (`ProviderSymbolNotFoundError`) so unknown ticker lookups do not trip provider circuit breakers for valid symbols.
- **Known issues / owner actions needed**: None for T08 (next up: `T09 — Accounts (one-time setup) & auth`).

## 2026-12-04 — T09 — Accounts (one-time setup) & auth
- **What changed**:
  - Installed `next-auth@5.0.0-beta.32` and `@auth/drizzle-adapter@1.11.3`. Built Auth.js v5 configuration under `src/core/auth/` (`providers.ts`, `nextAuth.ts`, `resolver.ts`, `index.ts`) using Drizzle Postgres tables (`users`, `accounts_oauth`, `sessions`, `verification_tokens`) with JWT session strategy and dynamic GitHub/Google OAuth provider enablement (`src/app/api/auth/[...nextauth]/route.ts`).
  - Implemented `accounts` module (`src/modules/accounts/`): Zod schemas + types (`schemas.ts`, `types.ts`), server Postgres service (`accountService.ts`) with last-write-wins `planAccountLwwMerge` + automatic `balance_events` recording, protected API routes (`GET /api/v1/me`, `GET/POST /api/v1/accounts`, `PATCH/DELETE /api/v1/accounts/[id]`, `POST /api/v1/sync`), and registered `accountsModule` in `src/modules/registry.ts`.
  - Upgraded Dexie schema to version 2 (`accounts`, `balanceEvents`) in `src/core/storage/localDb.ts` and built local-first `accountsStore` (`src/modules/accounts/client/accountsStore.ts`) + `authClient.ts`.
  - Built 3-step `AccountWizardDialog`, `/accounts` screen (`AccountsScreen.tsx`) with deposit/withdrawal/adjustment `balance_events` log and OAuth sign-in/cloud sync controls, and integrated active account switching, inline balance/risk updates, on-blur audit event commits, and strict mandatory-input enforcement into `CalculatorScreen.tsx`.
  - Registered GitHub OAuth app (`Waleed Trading Zone`), configured `AUTH_SECRET` / `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` on Vercel (Production + Preview), redeployed Production, and verified live GitHub OAuth sign-in (`GET /api/v1/me` `200 OK`) + Neon Postgres sync (`POST /api/v1/sync` `200 OK`).
- **Live URL**: `https://waleed-trading-zone.vercel.app` (`/calculator`, `/accounts`, `/api/v1/me`, `/api/v1/accounts`, `/api/v1/sync`, `/api/v1/openapi.json`).
- **Decisions made**:
  - Chose `strategy: "jwt"` with `DrizzleAdapter` in Auth.js v5 so signed-in users persist in Neon `users` / `accounts_oauth` tables without incurring a database cold-start query on every authenticated API request; kept dynamic import inside `resolveRequestAuth` so Vitest Node suites stay decoupled from Next.js runtime modules.
  - Committed inline calculator balance `balance_events` on input blur (`commitBalanceAuditEvent`) rather than every keystroke so calculator recalculations stay zero-latency (~0 ms) without polluting the audit trail with intermediate digits.
  - Made OAuth provider buttons render dynamically based on `AUTH_GITHUB_*` / `AUTH_GOOGLE_*` env vars while defaulting `/api/auth/session` safely when unconfigured so local-only offline usage and CI builds work with zero console errors.
- **Known issues / owner actions needed**: GitHub OAuth is active and verified on production (`https://waleed-trading-zone.vercel.app`). Google OAuth (`AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`) remains optional and will activate automatically if added later to Vercel + `.env.local`. Next task: `T10 — Instrument lookup & auto-add`.

## 2026-12-04 — T10 — Instrument lookup & auto-add
- **What changed**:
  - Implemented multi-provider instrument lookup & spec defaults under `src/modules/instruments/providers/` (`defaults.ts` `defaultsFor`, `yahooLookup.ts`, `binanceLookup.ts` using `data-api.binance.vision`/`api.binance.com` with 6 h cache, and optional `twelvedataLookup.ts`) plus `src/modules/instruments/server/lookupService.ts` (4 s timeout, 1 retry, circuit breakers, cross-provider symbol merging, ranking, and 502 outage mapping).
  - Extended `src/modules/instruments/schemas.ts`, `server/catalogService.ts`, and `index.ts` with `POST /api/v1/instruments/lookup`, `POST /api/v1/instruments`, `PATCH/DELETE /api/v1/instruments/[id]`, and `scope=mine` support on `GET /api/v1/instruments`, updating OpenAPI documentation automatically.
  - Extended local-first `catalogStore` (`saveInstrument`, `syncUserInstruments`) and built `lookupClient.ts` (`searchInstrumentsOnline`) + `InstrumentSpecDialog.tsx` (editable specs + broker `verified` toggle).
  - Updated `InstrumentPicker.tsx` and `CalculatorScreen.tsx` to offer `"Search online"` for unknown symbols (`AAPL`, `SOLUSD`, `USDPKR`), one-tap `"Add"`, inline `"Edit spec"`, `"verified"` / `"verify spec"` badges, and provider-outage manual-entry fallback.
  - Added provider/service/store/route unit tests and Playwright E2E coverage (`tests/e2e/lookup.spec.ts`) verifying online lookup, auto-add, offline persistence across reloads, spec verification, and outage fallback on mobile (`390x844`).
- **Live URL**: `https://waleed-trading-zone.vercel.app` (`/calculator`, `/api/v1/instruments/lookup`, `/api/v1/instruments`, `/api/v1/openapi.json`).
- **Decisions made**:
  - Used Binance's market-data endpoint (`data-api.binance.vision`) ahead of `api.binance.com` for `exchangeInfo` (cached 6 h) so global crypto pair lookup avoids regional HTTP 451 blocks in serverless environments.
  - Kept one-tap `"Add"` and spec edits 100% local-first in Dexie (`catalogStore`) regardless of sign-in state, syncing user-owned rows to Postgres (`POST /api/v1/instruments`, `PATCH /api/v1/instruments/[id]`) only when authenticated (`syncToServer`) to avoid unauthenticated 401 console noise.
  - Normalized Yahoo short currency symbols (e.g. `PKR=X` `"USD/PKR"` -> `USDPKR`) and merged `SOL-USD` + `SOLUSDT` into `SOLUSD` with both `yahooSymbol` and `binanceSymbol`.
- **Known issues / owner actions needed**: None for T10. Next task: `T11 — Broker profiles & spec verification`.

## 2026-12-04 — T11 (Broker profiles & spec verification)
- **Summary**: Implemented local-first broker profiles (`VebsonFX` prefilled as default), per-profile instrument contract/pip/lot/alias overrides (`override ?? instrument`), Drizzle/Postgres API endpoints, Dexie v3 offline persistence, the `/specs` Verify Specs screen with edit-in-place and one-tap verification, and live effective-spec switching inside `/calculator`.
- **Files created/modified**:
  - Domain & schemas: `src/modules/broker-profiles/types.ts`, `src/modules/broker-profiles/resolveSpec.ts`, `src/modules/broker-profiles/schemas.ts`, `src/modules/broker-profiles/index.ts`, `src/modules/registry.ts`
  - Server service & API: `src/modules/broker-profiles/server/brokerProfileService.ts`, `src/app/api/v1/broker-profiles/route.ts`, `src/app/api/v1/instruments/[id]/override/route.ts`
  - Client Dexie v3 & store: `src/core/storage/localDb.ts`, `src/modules/broker-profiles/client/brokerProfilesStore.ts`, `src/modules/broker-profiles/client/index.ts`
  - UI integration: `src/modules/broker-profiles/ui/VerifySpecsScreen.tsx`, `src/app/(app)/specs/page.tsx`, `src/modules/risk-calculator/ui/CalculatorScreen.tsx`, `src/modules/risk-calculator/ui/InstrumentPicker.tsx`
  - Tests: `src/modules/broker-profiles/resolveSpec.test.ts`, `src/modules/broker-profiles/client/brokerProfilesStore.test.ts`, `src/app/api/v1/broker-profiles/route.test.ts`, `src/app/api/v1/instruments/[id]/override/route.test.ts`, `tests/e2e/broker-profiles.spec.ts`
- **Verification**:
  - `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build`: all passed.
  - `pnpm test`: 42 test files, 141 unit tests passed.
  - `pnpm test:e2e`: 8 Playwright mobile E2E tests passed (including `tests/e2e/broker-profiles.spec.ts` confirming `"VebsonFX"` prefill, in-place contract override, verification badges, and live lot-size recalculation when switching broker profiles offline/online).
- **Decisions / notes**:
  - Effective spec resolution tracks `verified` independently per active broker profile so unverified instruments consistently display `"verify spec"` when creating or switching to a new profile.
  - Server override persistence resolves both UUIDs and local/seed identifiers (such as `seed:XAUUSD` or `XAUUSD`) and provisions missing bundled seed instruments into `instruments` on demand.
- **Known issues / owner actions needed**: None for T11. Next task: `T12 — PWA & performance pass`.

## 2026-12-04 — T12 (PWA & performance pass)
- **Summary**: Added installable PWA manifest, dark WTZ PNG/SVG app icons, a network-first/cache-first Service Worker (`public/sw.js`) with first-visit static chunk precaching (`PwaRegistrar`) for airplane-mode cold reloads, explicit font `swap`/`preload`, `optimizePackageImports`, build-time dev dependency cleanup, and major client-bundle splitting cutting `/calculator` First Load JS from `323 kB` down to `179 kB`.
- **Lighthouse Mobile Scores (`/calculator`, production `next start`)**:
  - **Performance**: `95` (`FCP 0.8 s`, `LCP 0.8 s`, `Speed Index 1.0 s`, `TBT 250 ms`, `TTI 3.8 s`, `CLS 0`, `unused-javascript: 0`)
  - **Accessibility**: `100`
  - **Best Practices**: `100`
  - **SEO**: `100`
- **Files created/modified**:
  - PWA shell & assets: `src/app/manifest.ts`, `public/sw.js`, `public/icons/icon.svg`, `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/icon-maskable-512.png`, `public/icons/apple-touch-icon.png`, `src/components/pwa/PwaRegistrar.tsx`, `src/app/layout.tsx`, `next.config.ts`, `package.json`, `pnpm-lock.yaml`
  - Performance & code splitting: `src/core/storage/localDbAsync.ts`, `src/modules/instruments/search.ts`, `src/modules/instruments/client/catalogStore.ts`, `src/modules/instruments/client/lookupClient.ts`, `src/modules/prices/client/fxStore.ts`, `src/modules/prices/client/livePrice.ts`, `src/modules/accounts/client/accountsStore.ts`, `src/modules/broker-profiles/client/brokerProfilesStore.ts`, `src/modules/broker-profiles/ui/VerifySpecsScreen.tsx`, `src/modules/risk-calculator/ui/calculatorStorage.ts`, `src/modules/risk-calculator/ui/CalculatorScreen.tsx`, `src/modules/risk-calculator/ui/InstrumentPicker.tsx`, `src/modules/risk-calculator/ui/InstrumentPickerDialog.tsx`
  - Tests: `tests/e2e/pwa.spec.ts`
- **Verification**:
  - `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build`: all passed.
  - `pnpm test`: 42 test files, 141 unit tests passed (`0.025 ms` local search, `122.65 ms` 100k risk calc benchmark).
  - `pnpm test:e2e`: all 9 Playwright mobile E2E tests passed (confirming valid PWA manifest + PNG icons, active `/sw.js`, `< 16 ms` keystroke DOM commit latency, and full offline/airplane-mode cold reload calculation).
- **Decisions / notes**:
  - Moved `shadcn` and `tw-animate-css` out of runtime `dependencies` into `devDependencies` (keeping `pnpm-lock.yaml` in sync) and split Dexie (`localDbAsync.ts`), Zod schemas (`await import("../schemas")` on remote sync/lookup/price pull only), Fuse.js indexing (lazy fallback after exact/prefix/substring search), and dialog modals (`InstrumentPickerDialog`, `AccountWizardDialog`, `InstrumentSpecDialog`) off the initial hydration critical path.
  - Kept `/api/*` and `/api/auth/*` completely bypassed by the Service Worker so live quotes, OAuth login, and cloud sync never serve stale cached responses.
- **Known issues / owner actions needed**: None for T12. Next task: `T13 — Hardening`.

## 2026-12-04 — T13 (Hardening)
- **Summary**: Hardened security headers & CSP, per-route rate limiting across all `/api/v1/*` handlers, request body size cap, Sentry-free structured JSON console logging with automatic credential/token redaction, App Router error boundaries, dependency security audit resolution (`postcss >=8.5.23`), `.env.example`, and deployment documentation in `README.md`.
- **Files created/modified**:
  - Security headers & audit override: `next.config.ts`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`
  - Rate limiting, payload guard & logging: `src/core/logging/logger.ts`, `src/core/logging/logger.test.ts`, `src/core/http/withHandler.ts`, `src/core/http/withHandler.test.ts`, `src/app/api/v1/health/route.ts`, `src/app/api/v1/openapi.json/route.ts`
  - Error boundaries & docs: `src/app/error.tsx`, `src/app/global-error.tsx`, `.env.example`, `README.md`
- **Verification**:
  - `pnpm audit --audit-level=high`: 0 high/critical vulnerabilities (`pnpm audit --prod`: 0 known vulnerabilities).
  - `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build`: all passed.
  - `pnpm test`: 43 test files, 145 unit tests passed.
  - `pnpm test:e2e`: 9 Playwright mobile E2E tests passed (zero CSP violations across `/calculator`, `/specs`, `/accounts`, and PWA offline mode).
- **Decisions / notes**:
  - Added `postcss >=8.5.23` override in `pnpm-workspace.yaml` (pnpm v12 workspace config) to patch transitive PostCSS high/moderate advisories cleanly (`drizzle-kit` dev-only `@esbuild-kit/esm-loader > esbuild` remains as a single dev-time moderate advisory).
  - Configured CSP `connect-src` for same-origin APIs + direct Binance WebSocket feeds (`wss://stream.binance.com:9443`, `wss://data-stream.binance.vision:9443`) and `form-action` for Auth.js OAuth redirects (`github.com`, `accounts.google.com`).
- **Known issues / owner actions needed**: None for T13. Next task: `T14 — Journal-ready schema & extension scaffolding`.

## 2026-12-04 — T14 (Journal-ready schema & extension scaffolding)
- **Summary**: Added the journal-ready database schema (`trades`, `tags`, `trade_tags`, `api_keys`), generated and applied Drizzle migration `0002_bright_loners.sql` on Neon Postgres, implemented the typed in-process event bus (`appEventBus`), registered disabled phase-2 stub descriptors (`journal`, `analytics`), built the `POST /api/v1/risk/calculate` server mirror, verified OpenAPI 3.1 route/schema completeness, and wrote the module extension guide (`docs/08_EXTENDING.md`) alongside a dummy-module extensibility test.
- **Files created/modified**:
  - Schema & migration: `src/core/db/schema/journal.ts`, `src/core/db/schema/index.ts`, `src/core/db/migrations/0002_bright_loners.sql`, `src/core/db/migrations/meta/*`
  - Event bus & stub modules: `src/core/events/bus.ts`, `src/core/events/bus.test.ts`, `src/modules/journal/index.ts`, `src/modules/analytics/index.ts`, `src/modules/registry.ts`, `src/modules/registry.test.ts`
  - Risk server mirror & OpenAPI: `src/modules/risk-calculator/schemas.ts`, `src/modules/risk-calculator/api/calculate.ts`, `src/modules/risk-calculator/index.ts`, `src/app/api/v1/risk/calculate/route.ts`, `src/app/api/v1/risk/calculate/route.test.ts`, `src/core/http/openapi.test.ts`
  - Docs: `docs/08_EXTENDING.md`, `README.md`, `docs/05_TASKS.md`, `docs/07_PROGRESS.md`
- **Verification**:
  - `pnpm db:generate` & `pnpm db:migrate`: applied cleanly on Neon Postgres.
  - `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build`: all passed.
  - `pnpm test`: 45 test files, 152 unit tests passed (including `bus.test.ts`, `route.test.ts`, `openapi.test.ts`, and `registry.test.ts` dummy-module extension proof).
  - `pnpm test:e2e`: all 9 Playwright mobile E2E tests passed.
- **Decisions / notes**:
  - Kept `journalModule` and `analyticsModule` registered with `enabled: false` so `/api/v1/openapi.json` and navigation omit unreleased endpoints until `T15`, while validating registration and conflict checks at boot.
  - Configured `POST /api/v1/risk/calculate` to invoke the exact pure `calculateRisk` engine with inline specs or seed-catalog `{ symbol }` lookup plus edge-cached `getUsdFxRates()` when cross-currency rates are not explicitly supplied.
- **Known issues / owner actions needed**: None for T14. Next task: `T15 — Save plan to journal (phase 2 starter)`.

## 2026-12-04 — T15 (Save plan to journal — phase 2 starter)
- **Summary**: Enabled the `journal` module (`enabled: true`), implemented offline-first + cloud-synced trade planning and lifecycle management (`planned` -> `open` -> `closed` / `cancelled`), added `"Save plan"` + `"Journal"` navigation to `/calculator`, built the `/journal` screen (`src/app/(app)/journal/page.tsx`) with status filters and exit-price P&L calculation, wired automatic `balance_events` (`reason: "trade"`) and account balance updates on close, exposed `/api/v1/trades` + `/api/v1/trades/[id]` in OpenAPI 3.1, and added `/journal` to PWA precaching.
- **Files created/modified**:
  - Journal domain, P&L & schemas: `src/modules/journal/types.ts`, `src/modules/journal/pnl.ts`, `src/modules/journal/pnl.test.ts`, `src/modules/journal/schemas.ts`, `src/modules/journal/index.ts`
  - Journal API & service: `src/modules/journal/server/journalService.ts`, `src/app/api/v1/trades/route.ts`, `src/app/api/v1/trades/route.test.ts`, `src/app/api/v1/trades/[id]/route.ts`, `src/app/api/v1/trades/[id]/route.test.ts`
  - Offline storage, store & UI: `src/core/storage/localDb.ts` (Dexie `v4` `trades` table), `public/sw.js` (`wtz-shell-v2` precaching `/journal`), `src/modules/accounts/client/accountsStore.ts`, `src/modules/journal/client/journalStore.ts`, `src/modules/journal/client/journalStore.test.ts`, `src/modules/journal/client/index.ts`, `src/modules/journal/ui/JournalScreen.tsx`, `src/app/(app)/journal/page.tsx`, `src/modules/risk-calculator/ui/CalculatorScreen.tsx`
  - Tests & docs: `src/modules/registry.test.ts`, `src/core/http/openapi.test.ts`, `tests/e2e/journal.spec.ts`, `docs/05_TASKS.md`, `docs/07_PROGRESS.md`
- **Verification**:
  - `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build`: all passed (`0` errors).
  - `pnpm test`: 49 test files, 160 unit tests passed (`pnl.test.ts`, `journalStore.test.ts`, `trades` route tests, `openapi.test.ts`, `registry.test.ts`, plus existing suites).
  - `pnpm test:e2e`: all 10 Playwright mobile E2E tests passed (including `tests/e2e/journal.spec.ts` full offline/reload trade lifecycle and `balance_events` audit update).
- **Decisions / notes**:
  - Lazy-loaded `@/modules/journal/client` only when the user taps `"Save plan"` so `/calculator` keeps its `184 kB` first-load budget and sub-16ms input-to-paint latency.
  - Updated `public/sw.js` (`wtz-shell-v2`) to precache `/journal` alongside `/calculator`, `/specs`, and `/accounts` so direct offline reloads on `/journal` stay self-contained without falling back to `/calculator`.
- **Known issues / owner actions needed**: None — all MVP roadmap tasks (`T01`–`T15`) are complete. Ready for production deployment verification and phase-2 backlog prioritization.
