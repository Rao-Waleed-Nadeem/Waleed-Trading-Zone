# 01 — Architecture

## Stack (all free)
| Concern | Choice | Why |
|---|---|---|
| Framework | **Next.js 15 (App Router) + TypeScript strict** | One repo for UI + API routes, first-class on Vercel |
| UI | Tailwind CSS + shadcn/ui, dark-first, mobile-first | Fast to build, accessible |
| Hosting | **Vercel Hobby** | Free, HTTPS URL, auto-deploy from GitHub. Personal use only (Hobby terms). |
| DB | **Neon Postgres (free)** + **Drizzle ORM** | Free, serverless, typed migrations. Pick region nearest Pakistan (Singapore/Mumbai if offered). Vercel function region set to match. |
| Auth | **Auth.js v5** (GitHub or Google OAuth) | Free. Calculator works **without login** (local-first); login enables sync. |
| Validation | **Zod** | Shared schemas client/server |
| Local store | **Dexie (IndexedDB)** | Instant reads, offline, sync later |
| Search (local) | **Fuse.js** | Sub-millisecond fuzzy search over catalog |
| Money math | **decimal.js-light** only for lot-step rounding; rest plain numbers w/ epsilon guards | Precision where it matters, speed everywhere |
| Tests | Vitest (unit), Playwright (1–2 smoke e2e) | |
| PWA | `@serwist/next` (or manual SW) | Installable + offline calc |
| CI | GitHub Actions: lint, typecheck, test | Free for public repos (make repo public or stay within free minutes) |
| Package mgr | pnpm | |

Free data sources (no card): **Yahoo Finance** unofficial `search` + `chart` endpoints (instrument lookup, prices), **Binance public REST/WS** (crypto, live ticks direct from browser),
**Frankfurter** (ECB FX rates, free, no key) for currency conversion. Optional keys (Twelve Data free tier, Alpha Vantage free) only as fallbacks, via env vars.
Unofficial endpoints can change/break → every provider sits behind an interface with fallbacks and a circuit breaker (see below).

## The zero-latency rule
```
keystroke ──▶ pure function calculateRisk(input, instrument, fxRates) ──▶ render      (same tick, no await, no fetch)
                                   ▲
         instrument + fxRates come from in-memory cache hydrated from IndexedDB at startup
background:  prices poll / WS, fx refresh (60s), catalog sync, account sync  → update cache → recompute
```
- The calculation module `src/modules/risk-calculator/engine/` is **pure TypeScript, zero imports from React/Next/DB**. Same code is reusable on server later.
- Never `await` anything in the input → output path. Debounce nothing.
- App shell is static/ISR; instrument catalog seed is bundled in the JS so first paint works with no network.
- Use `next/font` self-hosted, avoid heavy libs. Target Lighthouse perf ≥ 95 mobile, input-to-update < 16 ms.

## Folder structure
```
src/
  app/
    (app)/calculator/page.tsx         # main screen
    (app)/accounts/ ...               # later: settings
    api/v1/[...route]/route.ts        # single entry → dispatches to module routers (or one route.ts per resource)
  modules/                            # ★ every feature is a module
    registry.ts                       # lists enabled modules (id, routes, nav item, db schema, version)
    risk-calculator/
      engine/                         # pure math (calculate.ts, fx.ts, validate.ts, types.ts, *.test.ts)
      ui/                             # React components
      api/                            # route handlers
      index.ts                        # exports module descriptor
    instruments/                      # catalog, search, lookup providers, profiles
      providers/{yahoo,binance,twelvedata}.ts   # implement InstrumentProvider
    accounts/
    prices/                           # price + fx providers, caching
    journal/                          # FUTURE (stub folder + schema only)
    analytics/                        # FUTURE
  core/
    db/ (client.ts, schema/*.ts, migrations/)
    http/ (envelope.ts, errors.ts, withHandler.ts, rateLimit.ts)
    auth/
    config/env.ts                     # zod-validated env
    events/bus.ts                     # tiny in-process event bus (e.g. 'trade.planned') for cross-module hooks
  lib/ (utils)
data/instruments.seed.json
docs/  (this documentation)
```

## Extensibility contract (how future features plug in)
1. **New feature = new folder in `src/modules/<name>`** exporting a `ModuleDescriptor { id, version, routes, navItems, schema }`; add one line to `registry.ts`.
2. **API**: versioned `/api/v1/<resource>`; all handlers wrapped by `withHandler()` (auth, zod validation, error envelope, rate limit). Never write raw handlers.
3. **DB**: schema files per module under `core/db/schema/`; migrations via `drizzle-kit`; never edit applied migrations. Journal tables (`trades`, `trade_tags`) are created early (task T14) so data written later is compatible.
4. **Cross-module comms** only through exported service functions or the event bus — no importing another module's internals.
5. **Provider pattern** for anything external (`InstrumentProvider`, `PriceProvider`, `FxProvider`): add a provider by adding a file + registering it.
6. **Broker profiles**: instrument spec overrides keyed by `broker_profile_id`; switching broker = switching profile, not editing code.
7. **API keys (later)**: table + `Authorization: Bearer` support reserved in `withHandler` so scripts/EA/bots can call the API.
8. OpenAPI document auto-generated from zod schemas at `/api/v1/openapi.json`.

## Response envelope (all endpoints)
```json
{ "ok": true,  "data": { ... }, "meta": { "requestId": "…", "cached": false } }
{ "ok": false, "error": { "code": "VALIDATION_ERROR", "message": "…", "details": [ ... ] } }
```

## Provider resilience
Each provider call: timeout 4 s, 1 retry, in-memory + `Cache-Control: s-maxage` caching, circuit breaker (open 60 s after 3 failures), ordered fallback chain.
UI must degrade gracefully: if live price fails, user types entry manually; if FX fails, use last cached rate and show "rate age" warning (>10 min stale).

## Security & limits
Zod-validate everything; rate-limit `/instruments/lookup` and `/prices` per IP (in-memory + Upstash free optional); no secrets client-side; CSRF handled by Auth.js; CSP headers; no PII beyond email.
