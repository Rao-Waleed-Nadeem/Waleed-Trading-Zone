# 06 — Deployment (Free, Production)

## Accounts needed (all free, no card)
GitHub (owner already has: Rao-Waleed-Nadeem) · Vercel Hobby (sign in with GitHub) · Neon (sign in with GitHub) · Google/GitHub OAuth app for Auth.js.
When a login/consent screen appears, **pause and ask the owner to complete it**, then continue.

## Steps (agent performs; tasks T01, T02, T04)
1. `gh auth status` → if not logged in, ask owner to run `gh auth login` (or complete browser flow).
2. `gh repo create Rao-Waleed-Nadeem/Waleed-Trading-Zone --public --source=. --push` (public keeps GitHub Actions free; use private only if the owner prefers).
3. Vercel: *Add New → Project → import repo*. Framework: Next.js. Production branch `main`. Set function region (`bom1` Mumbai or `sin1` Singapore) in `vercel.json`.
4. Neon: create project in the nearest region, copy the **pooled** connection string. Add env vars in Vercel (Production + Preview) and `.env.local`:
   `DATABASE_URL`, `AUTH_SECRET` (`openssl rand -base64 32`), `AUTH_GITHUB_ID/SECRET` (or Google), `NEXT_PUBLIC_APP_URL`, optional `TWELVEDATA_KEY`.
5. Run migrations in CI or via `pnpm db:migrate` against Neon; `pnpm db:seed`.
6. Push to `main` → Vercel auto-builds. Verify: `/`, `/calculator`, `/api/v1/health`.
7. **Report to owner: the production URL** (`https://waleed-trading-zone.vercel.app` or whatever Vercel assigns) and how to install the PWA.

## Free-tier guardrails
- Vercel Hobby: personal/non-commercial use only; function timeout is short → provider calls ≤ 4 s. Cron: max once/day on Hobby.
- Neon free: scale-to-zero cold start; DB never on the calculator hot path.
- Public price APIs are rate-limited and unofficial → cache aggressively (edge `s-maxage`, client memory), never poll faster than every 5 s, and never fan out per keystroke.
- Never add a dependency or service that asks for a credit card.

## Release process
Feature branch → PR → CI green → squash merge to `main` → auto deploy. Roll back via Vercel "Promote previous deployment". Keep `main` always deployable.
