import { IDBKeyRange, indexedDB } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLocalDb, type WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import { AccountsClientStore, selectActiveAccount } from "./accountsStore";

function makeTestDb(): WaleedTradingZoneLocalDb {
  return createLocalDb(`wtz-accounts-test-${crypto.randomUUID()}`, {
    indexedDB,
    IDBKeyRange,
  });
}

describe("AccountsClientStore (local-first Dexie + sync)", () => {
  const openDbs: WaleedTradingZoneLocalDb[] = [];

  afterEach(async () => {
    for (const db of openDbs.splice(0)) {
      await db.delete();
    }
    vi.restoreAllMocks();
  });

  it("creates accounts locally, logs balance_events, persists across reloads, and switches active account", async () => {
    const db = makeTestDb();
    openDbs.push(db);

    const store = new AccountsClientStore();
    const { account: live } = await store.createAccount(
      {
        name: "VebsonFX Live",
        currency: "usd",
        balance: 1000,
        leverage: 100,
        defaultRiskMode: "percent",
        defaultRiskValue: 1,
      },
      { db, autoSync: false }
    );

    expect(live.currency).toBe("USD");
    expect(selectActiveAccount(store.getSnapshot())?.id).toBe(live.id);
    expect(store.getSnapshot().balanceEvents).toHaveLength(1);
    expect(store.getSnapshot().balanceEvents[0]?.reason).toBe("deposit");

    // Deposit +500 -> balance becomes 1500 and creates a 2nd balance event
    await store.recordBalanceChange(live.id, 500, "deposit", "Top-up", {
      db,
      autoSync: false,
    });
    expect(selectActiveAccount(store.getSnapshot())?.balance).toBe(1500);
    expect(store.getSnapshot().balanceEvents).toHaveLength(2);

    // Create second EUR account -> becomes active
    const { account: eur } = await store.createAccount(
      {
        name: "EUR Swing",
        currency: "EUR",
        balance: 2500,
        leverage: 50,
        defaultRiskMode: "amount",
        defaultRiskValue: 25,
      },
      { db, autoSync: false }
    );
    expect(selectActiveAccount(store.getSnapshot())?.id).toBe(eur.id);

    // Hydrate fresh store instance from IndexedDB
    const restored = new AccountsClientStore();
    await restored.hydrateFromLocalDb(db);
    expect(restored.getSnapshot().accounts).toHaveLength(2);
    expect(selectActiveAccount(restored.getSnapshot())?.name).toBe("EUR Swing");
    expect(restored.getSnapshot().balanceEvents).toHaveLength(3);
  });

  it("stays silent on 401 logged-out sync and merges merged server state when authenticated", async () => {
    const db = makeTestDb();
    openDbs.push(db);
    const store = new AccountsClientStore();

    const { account: local } = await store.createAccount(
      {
        name: "Offline Account",
        currency: "GBP",
        balance: 1000,
        leverage: 100,
        defaultRiskMode: "percent",
        defaultRiskValue: 1,
      },
      { db, autoSync: false }
    );

    const fetch401 = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ ok: false }), { status: 401 }));

    const unauthRes = await store.syncWithServer({ fetchImpl: fetch401, db });
    expect(unauthRes.unauthenticated).toBe(true);
    expect(store.getSnapshot().syncError).toBeNull();

    const serverAccount = {
      ...local,
      name: "Cloud Synced Account",
      balance: 2000,
      updatedAt: "2026-12-04T12:00:00.000Z",
    };

    const fetch200 = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            accounts: [serverAccount],
            balanceEvents: store.getSnapshot().balanceEvents,
            syncedAt: "2026-12-04T12:00:01.000Z",
          },
          meta: { requestId: "sync-1" },
        }),
        { status: 200 }
      )
    );

    const okRes = await store.syncWithServer({ fetchImpl: fetch200, db });
    expect(okRes.synced).toBe(true);
    expect(selectActiveAccount(store.getSnapshot())?.name).toBe("Cloud Synced Account");
    expect(selectActiveAccount(store.getSnapshot())?.balance).toBe(2000);
  });
});
