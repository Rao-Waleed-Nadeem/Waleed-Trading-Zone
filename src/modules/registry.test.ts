import { describe, expect, it } from "vitest";
import { createModuleRegistry, moduleRegistry } from "./registry";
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

  it("initializes global app moduleRegistry cleanly", () => {
    expect(Array.isArray(moduleRegistry.all)).toBe(true);
  });
});
