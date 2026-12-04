# 08 — Extending Waleed Trading Zone (Module Guide)

Adding a new feature module (such as a session timer, position presets, or alerts feed) requires **only a new module folder under `src/modules/<name>/`** plus **one registration line in `src/modules/registry.ts`**.

## Module Contract Rules

1. **Zero-latency boundary**: Never perform network calls or DB queries inside client calculator keystroke calculations.
2. **Server/Client import separation**: Keep `src/modules/<name>/index.ts` free of `"use client"`, JSX, React hooks, and `next-auth` imports so `src/modules/registry.ts`, `/api/v1/openapi.json`, and Vitest Node workers can import descriptors directly.
3. **Standard API envelope & rate limits**: Wrap every `/api/v1` route handler with `withHandler` (`src/core/http/withHandler.ts`), validate inputs with Zod, and pass `resolveRequestAuth` when authentication is optional or required.
4. **Cross-module events**: Communicate across modules using `appEventBus` (`src/core/events/bus.ts`) instead of importing private internals from another module.

---

## Worked Example: Adding a `"session-alerts"` Module

### 1. Create `src/modules/session-alerts/schemas.ts`

```ts
import { z } from "zod";

export const createAlertBodySchema = z.object({
  symbol: z.string().trim().toUpperCase().min(1).max(24),
  targetPrice: z.number().finite().positive(),
  note: z.string().trim().max(160).optional(),
});

export const alertResponseSchema = z.object({
  id: z.string().uuid(),
  symbol: z.string(),
  targetPrice: z.number(),
  createdAt: z.string(),
});
```

### 2. Create `src/modules/session-alerts/index.ts`

```ts
import type { ModuleDescriptor } from "@/modules/types";
import { alertResponseSchema, createAlertBodySchema } from "./schemas";

export const sessionAlertsModule: ModuleDescriptor = {
  id: "session-alerts",
  name: "Session Alerts",
  version: "0.1.0",
  enabled: true,
  routes: [
    {
      method: "POST",
      path: "/alerts",
      summary: "Create a price alert",
      tags: ["Alerts"],
      auth: "user",
      bodySchema: createAlertBodySchema,
      responseSchema: alertResponseSchema,
    },
  ],
  navItems: [
    {
      id: "alerts",
      label: "Alerts",
      href: "/alerts",
      order: 6,
    },
  ],
};
```

### 3. Add the API Route (`src/app/api/v1/alerts/route.ts`)

```ts
import { resolveRequestAuth } from "@/core/auth/resolver";
import { okResult, withHandler } from "@/core/http/withHandler";
import { createAlertBodySchema } from "@/modules/session-alerts/schemas";

export const POST = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    bodySchema: createAlertBodySchema,
    rateLimit: { limit: 30, windowMs: 60_000, keyPrefix: "alerts:create" },
  },
  async ({ body }) => {
    const alert = {
      id: crypto.randomUUID(),
      symbol: body.symbol,
      targetPrice: body.targetPrice,
      createdAt: new Date().toISOString(),
    };
    return okResult(alert, { status: 201 });
  }
);
```

### 4. Register 1 Line in `src/modules/registry.ts`

```ts
import { sessionAlertsModule } from "./session-alerts";

export const registeredModules: readonly ModuleDescriptor[] = [
  // ...existing modules
  sessionAlertsModule,
];
```

Once registered, `/api/v1/openapi.json` automatically discovers `POST /alerts`, extracts its Zod request/response schemas, and `moduleRegistry.getNavItems()` exposes its navigation item cleanly.

### 5. Optional Database Tables & Event Bus Integration

- **Postgres tables**: Add Drizzle definitions under `src/core/db/schema/<domain>.ts`, export them in `src/core/db/schema/index.ts`, then run `pnpm db:generate` and `pnpm db:migrate`.
- **Event bus**: Add new event types to `AppEventMap` in `src/core/events/bus.ts` and subscribe with `appEventBus.on("trade.planned", (event) => { ... })`.
