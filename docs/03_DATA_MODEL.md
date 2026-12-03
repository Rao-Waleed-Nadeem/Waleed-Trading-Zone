# 03 — Data Model (Postgres via Drizzle)

All tables: `id uuid pk default gen_random_uuid()`, `created_at`, `updated_at` timestamptz. `user_id` FK on user-owned rows. Soft-delete via `deleted_at` where noted.

## Auth.js tables
`users`, `accounts_oauth`, `sessions`, `verification_tokens` — standard Auth.js Drizzle adapter schema.

## Core (build in tasks T03–T06)
**broker_profiles**: `id`, `user_id`, `name` ("VebsonFX"), `notes`, `is_default bool`.

**instruments** (global catalog + user-added):
`id`, `symbol` (unique per scope), `name`, `asset_class` enum, `base_ccy`, `quote_ccy`, `contract_size numeric`, `pip_size numeric`, `digits int`,
`volume_min`, `volume_step`, `volume_max numeric`, `leverage_cap int null`, `yahoo_symbol`, `binance_symbol`, `source` enum('seed','yahoo','binance','twelvedata','manual'),
`created_by user_id null`, `deleted_at`. Index: `(lower(symbol))`, trigram on `name` (pg_trgm).

**instrument_overrides** (per broker profile; this is how broker differences are handled):
`id`, `broker_profile_id`, `instrument_id`, any spec column nullable-overrides (`contract_size`, `pip_size`, `volume_*`, `leverage_cap`, `symbol_alias` e.g. broker calls gold "GOLD"), `verified bool default false`, `verified_at`.
Unique `(broker_profile_id, instrument_id)`. Effective spec = override ?? instrument.

**trading_accounts** (named `trading_accounts` to avoid clash with OAuth accounts):
`id`, `user_id`, `name`, `currency char(3)`, `balance numeric(18,2)`, `leverage int`, `default_risk_mode` enum('percent','amount'), `default_risk_value numeric`,
`broker_profile_id`, `is_default bool`, `archived_at`.

**balance_events** (audit of balance changes; enables equity curve later): `id`, `trading_account_id`, `delta numeric`, `balance_after numeric`, `reason` enum('deposit','withdrawal','trade','adjustment'), `trade_id null`, `note`.

## Journal-ready (create in T14, used in later phase — do not build UI yet)
**trades**: `id`, `user_id`, `trading_account_id`, `instrument_id`, `direction`, `status` enum('planned','open','closed','cancelled'),
`entry numeric`, `sl numeric`, `tp numeric`, `lots numeric`, `risk_amount`, `risk_percent`, `rr`, `planned_at`, `opened_at`, `closed_at`, `exit_price`, `pnl numeric`, `fees numeric`,
`setup text`, `notes text`, `screenshots jsonb`, `calc_snapshot jsonb` (full RiskInput+output at planning time).
**tags** / **trade_tags**: many-to-many. **api_keys**: `id`, `user_id`, `name`, `key_hash`, `last_used_at`, `revoked_at`.

## Sync model (local-first)
Dexie mirrors `instruments`, `trading_accounts`, `instrument_overrides`, user settings. Each row has `updated_at` + `client_updated_at`; sync endpoint `POST /api/v1/sync` does last-write-wins per row (good enough for single user). Logged-out users keep everything locally and can "claim" it on first login.

## Migrations & seeding
`drizzle-kit generate/migrate`; seed script `pnpm db:seed` loads `data/instruments.seed.json` (idempotent upsert by symbol, `source='seed'`, global catalog).
Free-tier note: Neon free scales to zero → first query after idle may take ~0.5–1 s. That is acceptable **only because** the calculator never waits on the DB (local cache). Add a Vercel Cron (free, daily) hitting `/api/v1/health` to keep things warm and verify DB.
