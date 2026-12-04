import type { ModuleDescriptor } from "@/modules/types";

/**
 * Phase-2 Trade Journal module descriptor (disabled behind feature flag until T15).
 * Schema tables (`trades`, `tags`, `trade_tags`) are ready in `src/core/db/schema/journal.ts`.
 */
export const journalModule: ModuleDescriptor = {
  id: "journal",
  name: "Trade Journal",
  version: "0.1.0",
  enabled: false,
  routes: [
    {
      method: "GET",
      path: "/trades",
      summary: "List planned, open, and closed trades",
      tags: ["Journal"],
      auth: "user",
    },
    {
      method: "POST",
      path: "/trades",
      summary: "Save a planned trade snapshot from the risk calculator",
      tags: ["Journal"],
      auth: "user",
    },
  ],
  navItems: [
    {
      id: "journal",
      label: "Journal",
      href: "/journal",
      order: 4,
    },
  ],
};
