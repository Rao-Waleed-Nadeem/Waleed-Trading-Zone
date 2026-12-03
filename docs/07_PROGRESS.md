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
