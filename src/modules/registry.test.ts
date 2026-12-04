import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildOpenApiDocument } from "@/core/http/openapi";
import { createModuleRegistry, moduleRegistry, registeredModules } from "./registry";
import type { ModuleDescriptor } from "./types";

describe("module registry", () => {
  it("collects routes and navItems only from enabled modules", () => {
    const modules: ModuleDescriptor[] = [
      {
        id: "risk-calculator",
        name: "Risk Calculator",
        version: "1.0.0",
        enabled: true,
        routes: [
          {
            method: "POST",
            path: "/risk/calculate",
            summary: "Calculate position size",
            auth: "public",
          },
        ],
        navItems: [{ id: "calc", label: "Calculator", href: "/calculator", order: 1 }],
      },
      {
        id: "journal",
        name: "Trade Journal",
        version: "0.1.0",
        enabled: false,
        routes: [
          {
            method: "GET",
            path: "/trades",
            summary: "List trades",
            auth: "user",
          },
        ],
        navItems: [{ id: "journal", label: "Journal", href: "/journal", order: 2 }],
      },
    ];

    const registry = createModuleRegistry(modules);
    expect(registry.getEnabled().map((m) => m.id)).toEqual(["risk-calculator"]);
    expect(registry.getById("journal")?.enabled).toBe(false);
    expect(registry.getRoutes().map((r) => r.path)).toEqual(["/risk/calculate"]);
    expect(registry.getNavItems().map((n) => n.id)).toEqual(["calc"]);
  });

  it("throws on duplicate module ids", () => {
    const mod: ModuleDescriptor = {
      id: "dup",
      name: "Duplicate",
      version: "0.1.0",
      enabled: true,
      routes: [],
    };
    expect(() => createModuleRegistry([mod, mod])).toThrow(/Duplicate module id/);
  });

  it("initializes global app moduleRegistry cleanly with journal enabled & analytics flagged off", () => {
    expect(Array.isArray(moduleRegistry.all)).toBe(true);
    expect(moduleRegistry.getById("journal")?.enabled).toBe(true);
    expect(moduleRegistry.getById("analytics")?.enabled).toBe(false);
    expect(moduleRegistry.getRoutes().some((r) => r.path === "/trades")).toBe(true);
    expect(moduleRegistry.getRoutes().some((r) => r.path === "/risk/calculate")).toBe(true);
  });

  it("supports plugging in a dummy module with only a descriptor + 1 registry entry", () => {
    const dummyModule: ModuleDescriptor = {
      id: "dummy-alerts",
      name: "Dummy Alerts",
      version: "0.1.0",
      enabled: true,
      routes: [
        {
          method: "POST",
          path: "/alerts/dummy",
          summary: "Create dummy alert",
          tags: ["Dummy"],
          auth: "user",
          bodySchema: z.object({ symbol: z.string().min(1) }),
          responseSchema: z.object({ id: z.string() }),
        },
      ],
      navItems: [
        {
          id: "dummy-alerts",
          label: "Alerts",
          href: "/alerts",
          order: 99,
        },
      ],
    };

    const extendedRegistry = createModuleRegistry([...registeredModules, dummyModule]);
    expect(extendedRegistry.getById("dummy-alerts")?.enabled).toBe(true);
    expect(extendedRegistry.getNavItems().some((n) => n.id === "dummy-alerts")).toBe(true);

    const openApi = buildOpenApiDocument({ routes: extendedRegistry.getRoutes() });
    expect(openApi.paths["/alerts/dummy"]?.post).toBeDefined();
  });
});
