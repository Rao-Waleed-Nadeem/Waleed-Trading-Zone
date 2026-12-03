# 04 — API Spec (v1)

Base: `/api/v1`. JSON. Envelope per `01_ARCHITECTURE.md`. Auth: session cookie (Auth.js) or `Authorization: Bearer <api key>` (reserved). Public (no auth) endpoints are marked 🌐; they are rate-limited.

| Method & path | Auth | Purpose |
|---|---|---|
| `GET /health` 🌐 | – | status, db ping, version, region |
| `GET /openapi.json` 🌐 | – | generated spec |
| `GET /instruments?query=&class=&limit=` 🌐 | – | catalog search (server-side fuzzy, pg_trgm); used for sync/bootstrapping |
| `GET /instruments/catalog` 🌐 | – | full compact catalog + `etag` for client cache (cached `s-maxage=3600`) |
| `POST /instruments/lookup` 🌐 | – | **web search & auto-add**. Body `{ "query": "AAPL" }` → ranked candidates from providers, each with a normalized proposed spec |
| `POST /instruments` | user | create/accept an instrument from a lookup candidate (or manual). Body = instrument spec + `source` |
| `PATCH /instruments/:id` | user | edit spec (marks `verified` when asked) |
| `DELETE /instruments/:id` | user | soft-delete user-added instrument |
| `PUT /instruments/:id/override?profile=` | user | per-broker-profile override |
| `GET /prices?symbols=EURUSD,XAUUSD` 🌐 | – | last prices (edge-cached 5 s); response includes `asOf`, `source` |
| `GET /fx/rates` 🌐 | – | USD-based rate table + `asOf` (cached 60 s) |
| `GET /accounts` / `POST /accounts` | user | list / create trading account |
| `PATCH /accounts/:id` | user | update balance, risk defaults, leverage… (writes `balance_events` if balance changes) |
| `DELETE /accounts/:id` | user | archive |
| `GET/POST/PATCH /broker-profiles` | user | profiles |
| `POST /risk/calculate` 🌐 | – | **server mirror** of the engine (same pure function) for scripts/bots/tests. UI never calls it. |
| `POST /sync` | user | push/pull local-first changes |
| `GET /me` | user | profile & settings |
| **Reserved (future)** `GET/POST /trades`, `GET /analytics/summary`, `POST /api-keys` | user | journal & analytics modules |

## `POST /instruments/lookup` flow
1. Normalize query (trim, uppercase for tickers).
2. Run providers in parallel with 4 s timeout, merge & de-dupe, rank (exact symbol match > prefix > name match; prefer forex/metal/crypto/major exchange).
   - Yahoo Finance search: `https://query1.finance.yahoo.com/v1/finance/search?q=<q>` (needs a browser-like User-Agent; unofficial).
   - Binance: `exchangeInfo` for crypto pairs (cache 6 h).
   - Optional Twelve Data `symbol_search` if `TWELVEDATA_KEY` set.
3. For each candidate compute `proposedSpec` using `defaultsFor(assetClass, symbol)`:
   - forex: contract 100000, pip 0.0001 (0.01 if quote JPY), digits 5/3, step 0.01, min 0.01.
   - metals: XAU contract 100, XAG 5000, pip 0.1/0.01; indices: contract 1, pip 1.0, step 0.1 (CFD-style); crypto: contract 1, step 0.01; stock: contract 1 (shares), step 1, min 1.
   - quote currency from provider currency field, else inferred from symbol.
4. Return `{ candidates: [{ symbol, name, assetClass, exchange, quoteCcy, yahooSymbol, binanceSymbol, proposedSpec, confidence, needsVerification: true }] }`.
5. UI shows the top candidates; tapping one calls `POST /instruments` (adds to catalog + local cache), instantly selectable. One-tap "Add" — no form unless user taps "Edit specs".

## Standard errors
`VALIDATION_ERROR` 400, `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `RATE_LIMITED` 429, `PROVIDER_UNAVAILABLE` 502, `INTERNAL` 500. All include `requestId`.

## Conventions for adding endpoints later
Create `src/modules/<name>/api/<resource>.ts` exporting zod `input`/`output` schemas + handler wrapped in `withHandler`; register in module descriptor; the OpenAPI doc picks it up. Add contract test. Document it in this file.
