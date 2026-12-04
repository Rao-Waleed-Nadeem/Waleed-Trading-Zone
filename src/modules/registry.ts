import { accountsModule } from "./accounts";
import { analyticsModule } from "./analytics";
import { brokerProfilesModule } from "./broker-profiles";
import { instrumentsModule } from "./instruments";
import { journalModule } from "./journal";
import { pricesModule } from "./prices";
import { riskCalculatorModule } from "./risk-calculator";
import type { ModuleDescriptor, ModuleNavItem, ModuleRouteMeta } from "./types";

export interface ModuleRegistry {
  all: readonly ModuleDescriptor[];
  getEnabled: () => ModuleDescriptor[];
  getById: (id: string) => ModuleDescriptor | undefined;
  getRoutes: () => ModuleRouteMeta[];
  getNavItems: () => ModuleNavItem[];
}

export function createModuleRegistry(modules: readonly ModuleDescriptor[]): ModuleRegistry {
  const seenIds = new Set<string>();
  for (const mod of modules) {
    if (seenIds.has(mod.id)) {
      throw new Error(`Duplicate module id registered: "${mod.id}"`);
    }
    seenIds.add(mod.id);
  }

  return {
    all: modules,
    getEnabled: () => modules.filter((mod) => mod.enabled),
    getById: (id: string) => modules.find((mod) => mod.id === id),
    getRoutes: () => modules.filter((mod) => mod.enabled).flatMap((mod) => mod.routes),
    getNavItems: () =>
      modules
        .filter((mod) => mod.enabled)
        .flatMap((mod) => mod.navItems ?? [])
        .sort((a, b) => (a.order ?? 100) - (b.order ?? 100)),
  };
}

/**
 * Feature modules are registered here as they are implemented
 * (e.g. risk-calculator, instruments, accounts, prices, journal, analytics).
 */
export const registeredModules: readonly ModuleDescriptor[] = [
  riskCalculatorModule,
  instrumentsModule,
  pricesModule,
  accountsModule,
  brokerProfilesModule,
  journalModule,
  analyticsModule,
];

export const moduleRegistry = createModuleRegistry(registeredModules);
