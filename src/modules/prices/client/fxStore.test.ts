import { IDBKeyRange, indexedDB } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLocalDb, type WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import { FxClientStore } from "./fxStore";

function makeTestDb(): WaleedTradingZoneLocalDb {
  return createLocalDb(`wtz-fx-test-${crypto.randomUUID()}`, {
    indexedDB,
    IDBKeyRange,
  });
}

describe("FxClientStore (memory + IndexedDB cache + manual overrides)", () => {
  const openDbs: WaleedTradingZoneLocalDb[] = [];

  afterEach(async () => {
    for (const db of openDbs.splice(0)) {
      await db.delete();
    }
    vi.restoreAllMocks();
  });

  it("refreshes rates, persists to Dexie kv, and retains cached rates when server fails", async () => {
    const db = makeTestDb();
    openDbs.push(db);
    const store = new FxClientStore();

    const okFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            base: "USD",
            rates: { USD: 1, EUR: 0.9, GBP: 0.79, JPY: 150 },
            asOf: "2026-12-04T10:00:00.000Z",
            source: "frankfurter",
          },
          meta: { requestId: "req-1" },
        }),
        { status: 200 }
      )
    );

    const firstResult = await store.refreshFromServer({ fetchImpl: okFetch, db });
    expect(firstResult.ok).toBe(true);
    expect(store.getSnapshot().rates.JPY).toBe(150);
    expect(store.getSnapshot().rates.EUR).toBe(0.9);
    expect(store.getSnapshot().error).toBeNull();

    // Hydrating a fresh store instance reads cached rates from IndexedDB even offline
    const restoredStore = new FxClientStore();
    await restoredStore.hydrateFromLocalDb(db);
    expect(restoredStore.getSnapshot().rates.JPY).toBe(150);
    expect(restoredStore.getSnapshot().source).toBe("frankfurter");

    // Server failure preserves cached rates and sets graceful message
    const failFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "PROVIDER_UNAVAILABLE", message: "Upstream FX providers down" },
        }),
        { status: 502 }
      )
    );

    const failResult = await restoredStore.refreshFromServer({ fetchImpl: failFetch, db });
    expect(failResult.ok).toBe(false);
    expect(restoredStore.getSnapshot().rates.JPY).toBe(150);
    expect(restoredStore.getSnapshot().error).toMatch(/Using last cached FX rates/i);
  });

  it("persists manual FX overrides synchronously in memory and IndexedDB", async () => {
    const db = makeTestDb();
    openDbs.push(db);
    const store = new FxClientStore();

    await store.setManualOverride("USD/JPY", 150, db);
    expect(store.getSnapshot().manualOverrides["USD/JPY"]).toBe(150);

    const restored = new FxClientStore();
    await restored.hydrateFromLocalDb(db);
    expect(restored.getSnapshot().manualOverrides["USD/JPY"]).toBe(150);

    await restored.setManualOverride("USD/JPY", null, db);
    expect(restored.getSnapshot().manualOverrides["USD/JPY"]).toBeUndefined();
  });
});
