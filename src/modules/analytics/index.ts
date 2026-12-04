import type { ModuleDescriptor } from "@/modules/types";

/**
 * Phase-2 Analytics module descriptor (disabled behind feature flag).
 */
export const analyticsModule: ModuleDescriptor = {
  id: "analytics",
  name: "Trading Analytics",
  version: "0.1.0",
  enabled: false,
  routes: [
    {
      method: "GET",
      path: "/analytics/summary",
      summary: "Win rate, expectancy, and equity curve summary",
      tags: ["Analytics"],
      auth: "user",
    },
  ],
  navItems: [
    {
      id: "analytics",
      label: "Analytics",
      href: "/analytics",
      order: 5,
    },
  ],
};
