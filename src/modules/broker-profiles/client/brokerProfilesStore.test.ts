import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { createLocalDb, resetLocalDbCache } from "@/core/storage/localDb";
import { DEFAULT_BROKER_PROFILE_NAME } from "../types";
import { BrokerProfilesClientStore } from "./brokerProfilesStore";

describe("BrokerProfilesClientStore", () => {
  afterEach(() => {
    resetLocalDbCache();
  });

  it("prefills VebsonFX profile synchronously and persists it on first Dexie hydration", async () => {
    const store = new BrokerProfilesClientStore();
    expect(store.getActiveProfile().name).toBe(DEFAULT_BROKER_PROFILE_NAME);

    const db = createLocalDb(`test-bp-${Date.now()}-${Math.random()}`);
    await store.hydrateFromLocalDb({ db });

    const persisted = await db.brokerProfiles.toArray();
    expect(persisted).toHaveLength(1);
    expect(persisted[0]?.name).toBe("VebsonFX");
    expect(persisted[0]?.isDefault).toBe(true);
    db.close();
  });

  it("creates a second profile, switches profiles, and isolates per-profile overrides", async () => {
    const db = createLocalDb(`test-bp-switch-${Date.now()}-${Math.random()}`);
    const store = new BrokerProfilesClientStore();
    await store.hydrateFromLocalDb({ db });

    const defaultId = store.getActiveProfile().id;
    await store.upsertOverride(
      defaultId,
      { id: "seed:XAUUSD", symbol: "XAUUSD" },
      { contractSize: 100, verified: true },
      { db }
    );

    const centProfile = await store.createProfile(
      { name: "Broker B (10x)", notes: "Micro lot gold" },
      { db }
    );
    expect(store.getActiveProfile().id).toBe(centProfile.id);

    await store.upsertOverride(
      centProfile.id,
      { id: "seed:XAUUSD", symbol: "XAUUSD" },
      { contractSize: 10, symbolAlias: "GOLD.m", verified: false },
      { db }
    );

    expect(store.getOverrideForSymbol("XAUUSD", defaultId)?.contractSize).toBe(100);
    expect(store.getOverrideForSymbol("XAUUSD", defaultId)?.verified).toBe(true);

    expect(store.getOverrideForSymbol("XAUUSD", centProfile.id)?.contractSize).toBe(10);
    expect(store.getOverrideForSymbol("XAUUSD", centProfile.id)?.verified).toBe(false);
    expect(store.getOverrideForSymbol("XAUUSD", centProfile.id)?.symbolAlias).toBe("GOLD.m");

    // Re-hydrate from fresh store instance against same Dexie DB
    const store2 = new BrokerProfilesClientStore();
    await store2.hydrateFromLocalDb({ db });
    expect(store2.getActiveProfile().name).toBe("Broker B (10x)");
    expect(store2.getOverrideForSymbol("XAUUSD")?.contractSize).toBe(10);

    await store2.clearOverride(centProfile.id, { symbol: "XAUUSD" }, { db });
    expect(store2.getOverrideForSymbol("XAUUSD")).toBeNull();
    db.close();
  });
});
