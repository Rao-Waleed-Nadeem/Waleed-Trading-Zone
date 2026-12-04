import { IDBKeyRange, indexedDB } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLocalDb, type WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import type { CatalogInstrument } from "../types";
import { catalogStore } from "./catalogStore";

function makeTestDb(): WaleedTradingZoneLocalDb {
  return createLocalDb(`wtz-test-${crypto.randomUUID()}`, {
    indexedDB,
    IDBKeyRange,
  });
}

describe("catalogStore (Dexie offline-first + background refresh)", () => {
  const openDbs: WaleedTradingZoneLocalDb[] = [];

  afterEach(async () => {
    catalogStore.resetForTests();
    for (const db of openDbs.splice(0)) {
      await db.delete();
    }
  });

  it("returns XAUUSD in < 5 ms synchronously from bundled seed even before hydration or network", () => {
    const start = performance.now();
    const hits = catalogStore.search("xau");
    const elapsedMs = performance.now() - start;

    expect(hits[0]?.symbol).toBe("XAUUSD");
    expect(elapsedMs).toBeLessThan(5);
  });

  it("hydrates Dexie from bundled seed on first run and preserves cached overrides on subsequent runs", async () => {
    const db = makeTestDb();
    openDbs.push(db);

    const snap1 = await catalogStore.hydrateFromLocalDb(db);
    expect(snap1.hydratedFromDb).toBe(true);
    expect(snap1.instruments.length).toBeGreaterThanOrEqual(60);

    const storedXau = await db.instruments.get("XAUUSD");
    expect(storedXau?.symbol).toBe("XAUUSD");

    // Simulate user-cached/custom instrument saved in IndexedDB
    const customSol: CatalogInstrument = {
      id: "custom:SOLUSD",
      symbol: "SOLUSD",
      name: "Solana / USD",
      assetClass: "crypto",
      baseCcy: "SOL",
      quoteCcy: "USD",
      contractSize: 1,
      pipSize: 0.01,
      digits: 2,
      volumeMin: 0.01,
      volumeStep: 0.01,
      volumeMax: 1000,
      source: "binance",
      verified: true,
    };
    await db.instruments.put(customSol);

    catalogStore.resetForTests();
    const snap2 = await catalogStore.hydrateFromLocalDb(db);
    expect(snap2.bySymbol.get("SOLUSD")?.verified).toBe(true);
    expect(catalogStore.search("sol")[0]?.symbol).toBe("SOLUSD");
  });

  it("refreshes from server catalog in background using ETag and handles 304 & offline gracefully", async () => {
    const db = makeTestDb();
    openDbs.push(db);
    await catalogStore.hydrateFromLocalDb(db);

    const listener = vi.fn();
    const unsub = catalogStore.subscribe(listener);

    const serverInstrument: CatalogInstrument = {
      id: "srv-aapl",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetClass: "stock",
      quoteCcy: "USD",
      contractSize: 1,
      pipSize: 0.01,
      digits: 2,
      volumeMin: 1,
      volumeStep: 1,
      volumeMax: 10000,
      source: "yahoo",
      verified: false,
    };

    const fetchUpdate = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            version: 1,
            etag: '"abc123"',
            count: 1,
            instruments: [serverInstrument],
          },
          meta: { requestId: "r1", cached: false },
        }),
        { status: 200, headers: { "content-type": "application/json", etag: '"abc123"' } }
      )
    );

    const res1 = await catalogStore.refreshInBackground({ db, fetchImpl: fetchUpdate });
    expect(res1.status).toBe("updated");
    expect(catalogStore.getBySymbol("AAPL")?.name).toBe("Apple Inc.");
    expect(catalogStore.getSnapshot().etag).toBe('"abc123"');
    expect(listener).toHaveBeenCalled();

    // Next refresh should send If-None-Match and handle 304 Not Modified
    const fetch304 = vi.fn().mockResolvedValue(new Response(null, { status: 304 }));
    const res2 = await catalogStore.refreshInBackground({ db, fetchImpl: fetch304 });
    expect(res2.status).toBe("not_modified");
    expect(fetch304).toHaveBeenCalledWith(
      "/api/v1/instruments/catalog",
      expect.objectContaining({
        headers: expect.objectContaining({ "If-None-Match": '"abc123"' }),
      })
    );

    // Offline failure keeps local cache intact and resolves gracefully
    const fetchOffline = vi.fn().mockRejectedValue(new Error("net::ERR_INTERNET_DISCONNECTED"));
    const res3 = await catalogStore.refreshInBackground({ db, fetchImpl: fetchOffline });
    expect(res3.status).toBe("offline_or_error");
    expect(catalogStore.search("aapl")[0]?.symbol).toBe("AAPL");

    unsub();
  });

  it("saves newly added instruments offline when logged out (401) and syncs when authenticated (201)", async () => {
    const db = makeTestDb();
    openDbs.push(db);
    await catalogStore.hydrateFromLocalDb(db);

    const fetch401 = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ ok: false }), { status: 401 }));

    const localRes = await catalogStore.saveInstrument(
      {
        symbol: "SOLUSD",
        name: "Solana / US Dollar",
        assetClass: "crypto",
        baseCcy: "SOL",
        quoteCcy: "USD",
        contractSize: 1,
        pipSize: 0.01,
        digits: 2,
        volumeMin: 0.01,
        volumeStep: 0.01,
        volumeMax: 100,
        binanceSymbol: "SOLUSDT",
        yahooSymbol: "SOL-USD",
        source: "binance",
        verified: false,
      },
      { db, fetchImpl: fetch401 }
    );

    expect(localRes.synced).toBe(false);
    expect(localRes.instrument.symbol).toBe("SOLUSD");
    expect(catalogStore.search("solusd")[0]?.symbol).toBe("SOLUSD");

    const dbRow = await db.instruments.get("SOLUSD");
    expect(dbRow?.binanceSymbol).toBe("SOLUSDT");

    const serverUuid = "00000000-0000-4000-8000-000000000333";
    const fetch201 = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            instrument: {
              ...localRes.instrument,
              id: serverUuid,
              verified: true,
            },
          },
          meta: { requestId: "inst-1" },
        }),
        { status: 201 }
      )
    );

    const syncedRes = await catalogStore.saveInstrument(
      {
        symbol: "SOLUSD",
        name: "Solana / US Dollar",
        assetClass: "crypto",
        baseCcy: "SOL",
        quoteCcy: "USD",
        contractSize: 1,
        pipSize: 0.01,
        digits: 2,
        volumeMin: 0.01,
        volumeStep: 0.01,
        volumeMax: 100,
        binanceSymbol: "SOLUSDT",
        yahooSymbol: "SOL-USD",
        source: "binance",
        verified: true,
      },
      { db, fetchImpl: fetch201 }
    );

    expect(syncedRes.synced).toBe(true);
    expect(catalogStore.getBySymbol("SOLUSD")?.id).toBe(serverUuid);
    expect(catalogStore.getBySymbol("SOLUSD")?.verified).toBe(true);
  });
});
