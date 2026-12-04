import type { WaleedTradingZoneLocalDb } from "./localDb";

let cachedPromise: Promise<WaleedTradingZoneLocalDb | null> | null = null;

/**
 * Dynamically loads Dexie (`./localDb`) on demand so initial page JS bundles
 * do not pay ~85 KiB of IndexedDB schema setup synchronously before first paint.
 */
export function getLocalDbAsync(): Promise<WaleedTradingZoneLocalDb | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (!cachedPromise) {
    cachedPromise = import("./localDb").then((mod) => mod.getLocalDb());
  }
  return cachedPromise;
}

export function resetLocalDbAsyncCache(): void {
  cachedPromise = null;
}
