# 00 — Project Brief

## Product
**Waleed Trading Zone** — a lightning-fast web app for position sizing / risk management, built for a discretionary trader
working on a broker web terminal (https://webtrading.vebsonfx.com/terminal). First feature: **Risk Calculator**.
Future features: trade journal, analytics, broker profiles, alerts. The architecture must make those additive, not rewrites.

## Owner
Waleed Nadeem — CS student, full-stack AI engineer. Comfortable with Next.js/TypeScript/Postgres. Repo: `Rao-Waleed-Nadeem/Waleed-Trading-Zone`.

## Hard constraints
1. **0 cost** — free tiers only (Vercel Hobby, Neon free, free public price APIs). No credit card.
2. **~0 latency** — calculator math is client-side and synchronous. Instant on every keystroke. Installable PWA, works offline for calculation.
3. **Production, not local** — deployed on Vercel; the owner opens a public HTTPS URL. Auto-deploy on push to `main`.
4. **Extensible** — versioned REST API (`/api/v1`), module-per-feature, DB schema already journal-ready.
5. **Broker-agnostic** — instrument specs (contract size, lot step, etc.) live in swappable **broker profiles**.

## Core user story (Risk Calculator)
1. One-time: create an **Account** (name, currency, starting balance, leverage, default risk mode & value, broker profile).
2. Pick an instrument (type or search). Instant local fuzzy search over the catalog; if not found, "Search the web" finds it online and **adds it automatically**.
3. Enter **mandatory** inputs: Entry price, Stop Loss, Take Profit. Account balance + risk (% or fixed amount) come from the Account (editable inline).
4. Instantly see: **Lot size**, risk amount, SL/TP in pips/points and money, reward, R:R, margin required, warnings.
5. Copy lot size with one tap. (Phase later: save the plan as a journal entry.)

## Mandatory ("lazmi") inputs — the calculator refuses to show a lot size until all are valid
Account balance (from account), risk (% or amount), instrument, **entry**, **stop loss**, **take profit**.
Direction is auto-detected from SL/TP position relative to entry (long: SL < entry < TP; short: TP < entry < SL); invalid ordering shows a clear error.

## Instruments in scope now
- All forex pairs: majors, minors/crosses, common exotics.
- Metals: XAUUSD, XAGUSD, XPTUSD, XPDUSD.
- Index CFDs, energies (oil, gas).
- Crypto: **BTCUSD** (and ETHUSD seeded).
- Anything else via "type & search online → auto add" (stocks, ETFs, other crypto, other forex, commodities).
Seed file: `data/instruments.seed.json`. Seeded specs are **industry-typical defaults, unverified for this broker** → `verified=false` until the owner confirms from the broker terminal's symbol specification.

## Non-goals (for now)
Order execution, broker connectivity, copy-trading, paid data feeds, multi-user SaaS billing.
