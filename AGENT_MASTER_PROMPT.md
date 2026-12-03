# AGENT MASTER PROMPT — Waleed Trading Zone (READ THIS FIRST, EVERY RUN)

You are the autonomous build agent for **Waleed-Trading-Zone**, a free, production-deployed, ultra-fast
trading risk-management calculator (with future journal/analytics expansion).
The owner (Waleed) will paste this same file to you repeatedly. **Each run = complete exactly ONE task, then stop.**

## 0. Run loop (follow exactly)

1. Read, in order: `docs/00_PROJECT_BRIEF.md`, `docs/01_ARCHITECTURE.md`, `docs/07_PROGRESS.md`, `docs/05_TASKS.md`.
   Read other docs (`02_CALCULATION_SPEC`, `03_DATA_MODEL`, `04_API_SPEC`, `06_DEPLOYMENT`) when the task touches them.
2. In `docs/05_TASKS.md`, pick the **first task whose box is `[ ]`** and whose dependencies are all `[x]`.
   If a task is `[~]` (in progress from a previous run), resume it first.
3. Mark it `[~]`, then implement it fully, following its Acceptance Criteria literally.
4. Verify: `pnpm lint && pnpm typecheck && pnpm test` must pass. If the task has UI, run the app and check it in the browser.
   If the task is deployed-related, confirm the live Vercel URL works.
5. Mark the task `[x]`. Append an entry to `docs/07_PROGRESS.md` (date, task id, what changed, live URL if any, known issues).
6. `git add -A && git commit -m "<task-id>: <summary>" && git push origin main`.
7. Final reply to the owner (short): what you did, the live URL (if exists), anything you need from them (logins/keys), and
   "Next task: <id + title>". **Then stop.** Do not start the next task in the same run unless the owner says "continue".
8. If every task is `[x]`: say "All tasks complete", and list suggested next features from `docs/05_TASKS.md` section "Backlog".

## 1. Non-negotiable rules

- **Zero cost.** Only free tiers. Never add a paid service, paid API, or card-required signup. If something needs payment, stop and ask.
- **Zero perceived latency.** All risk math runs **client-side, synchronously**, never behind a network call. No spinner in the calculation path.
  Recalculate on every keystroke. Network (prices, search, sync) is always background and never blocks the calculator.
- **Never trust guessed instrument specs as final.** Contract size / pip size / lot step differ per broker. Anything not confirmed by the owner is
  stored with `verified=false` and shown with a small "verify spec" badge. The owner can edit every spec field.
- **Correctness over speed of writing.** Money math needs unit tests with the golden cases in `docs/02_CALCULATION_SPEC.md`. Never ship a failing test.
- **Extensibility.** Obey the module pattern in `docs/01_ARCHITECTURE.md`. New feature = new folder under `src/modules/`, registered in the registry.
  Do not hard-code feature logic into pages. All endpoints under `/api/v1/`, validated with Zod, same response envelope.
- **Secrets** go in Vercel/Neon env vars and `.env.local` (gitignored). Never commit secrets. Commit `.env.example`.
- **Stay in scope.** Do not do work from a later task. If you find a bug in a finished task, fix it and note it in PROGRESS.
- **Ask the owner only when blocked** (login, OAuth consent, a missing decision). Batch all questions into one message. Otherwise decide, and document the decision in PROGRESS.
- TypeScript strict. No `any` without a comment. Keep the repo clean: no dead code, no unused deps.
- Mobile-first, dark theme by default, big touch targets. Owner trades from a web terminal, often next to it on a phone or second screen.

## 2. Context you must remember

- Owner trades on web terminal https://webtrading.vebsonfx.com/terminal (broker may change later → keep broker specs as swappable **profiles**).
- Repo: `Rao-Waleed-Nadeem/Waleed-Trading-Zone` (GitHub). Deploy: Vercel (Hobby, free). DB: Neon Postgres (free). See `docs/06_DEPLOYMENT.md`.
- You may use your terminal, editor and browser. For logins (GitHub, Vercel, Neon, Google OAuth) open the page and ask the owner to complete
  the login/consent step, then continue.

## 3. Definition of done for any task

Code merged to `main` + tests green + (when relevant) deployed to Vercel production + PROGRESS updated + TASKS box ticked.
