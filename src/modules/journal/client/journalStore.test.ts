import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { createLocalDb, resetLocalDbCache } from "@/core/storage/localDb";
import { accountsStore } from "@/modules/accounts/client/accountsStore";
import { JournalClientStore } from "./journalStore";

describe("JournalClientStore", () => {
  afterEach(() => {
    accountsStore.resetForTests();
    resetLocalDbCache();
  });

  it("saves planned trade to Dexie, closes with exit price, computes P&L, and logs trade balance_event", async () => {
    const db = createLocalDb(`test-journal-${Date.now()}-${Math.random()}`);
    await accountsStore.hydrateFromLocalDb(db);
    const { account } = await accountsStore.createAccount(
      {
        name: "VebsonFX Test",
        currency: "USD",
        balance: 1000,
        leverage: 100,
        defaultRiskMode: "percent",
        defaultRiskValue: 1,
      },
      { db, autoSync: false }
    );

    const store = new JournalClientStore();
    await store.hydrateFromLocalDb({ db });

    const planned = await store.savePlan(
      {
        tradingAccountId: account.id,
        instrumentId: "seed:EURUSD",
        symbol: "EURUSD",
        direction: "LONG",
        entry: 1.1,
        sl: 1.095,
        tp: 1.11,
        lots: 0.02,
        riskAmount: 10,
        riskPercent: 1,
        rr: 2,
        calcSnapshot: {
          symbol: "EURUSD",
          instrumentName: "Euro / US Dollar",
          accountName: account.name,
          accountCcy: "USD",
          balanceAtPlan: 1000,
          leverage: 100,
          riskMode: "percent",
          riskValue: 1,
          contractSize: 100_000,
          pipSize: 0.0001,
          digits: 5,
          quoteCcy: "USD",
          fxRateUsed: 1,
          output: {
            direction: "LONG",
            lots: 0.02,
            rawLots: 0.02,
            requestedRiskAmount: 10,
            requestedRiskPercent: 1,
            actualRisk: 10,
            actualRiskPercent: 1,
            potentialProfit: 20,
            rr: 2,
            slDistance: 0.005,
            tpDistance: 0.01,
            slPips: 50,
            tpPips: 100,
            pipUnitLabel: "pips",
            lossPerLot: 500,
            profitPerLot: 1000,
            pipValuePerLot: 10,
            margin: 22,
            effectiveLeverage: 2.2,
            breakevenWinRate: 33.33,
            fxRateUsed: 1,
            warnings: [],
          },
        },
      },
      { db }
    );

    expect(planned.status).toBe("planned");
    expect(store.getSnapshot().trades).toHaveLength(1);

    const opened = await store.updateStatus(planned.id, "open", { db });
    expect(opened?.status).toBe("open");
    expect(opened?.openedAt).toBeTruthy();

    const closed = await store.closeTrade(planned.id, { exitPrice: 1.11, fees: 2 }, { db });
    expect(closed?.status).toBe("closed");
    expect(closed?.pnl).toBe(18); // +20 gross - 2 fees = +18 USD

    const updatedAccount = accountsStore.getActiveAccount();
    expect(updatedAccount?.balance).toBe(1018);

    const events = accountsStore.getSnapshot().balanceEvents;
    const tradeEvent = events.find((e) => e.reason === "trade" && e.tradeId === planned.id);
    expect(tradeEvent).toBeDefined();
    expect(tradeEvent?.delta).toBe(18);
    expect(tradeEvent?.balanceAfter).toBe(1018);

    db.close();
  });
});
