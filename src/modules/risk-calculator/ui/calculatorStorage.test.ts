import { IDBKeyRange, indexedDB } from "fake-indexeddb";
import { afterEach, describe, expect, it } from "vitest";
import { createLocalDb, type WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import {
  loadCalculatorAccount,
  loadInstrumentLevels,
  loadLastSymbol,
  saveCalculatorAccount,
  saveInstrumentLevels,
  saveLastSymbol,
} from "./calculatorStorage";

describe("calculatorStorage (Dexie persistence)", () => {
  const dbs: WaleedTradingZoneLocalDb[] = [];

  function makeDb() {
    const db = createLocalDb(`wtz-calc-test-${crypto.randomUUID()}`, {
      indexedDB,
      IDBKeyRange,
    });
    dbs.push(db);
    return db;
  }

  afterEach(async () => {
    for (const db of dbs.splice(0)) {
      await db.delete();
    }
  });

  it("saves and restores temporary manual account settings in Dexie", async () => {
    const db = makeDb();
    expect(await loadCalculatorAccount(db)).toBeNull();

    await saveCalculatorAccount(
      {
        balance: "5000",
        currency: "EUR",
        leverage: "200",
        riskMode: "amount",
        riskValue: "50",
      },
      db
    );

    expect(await loadCalculatorAccount(db)).toEqual({
      balance: "5000",
      currency: "EUR",
      leverage: "200",
      riskMode: "amount",
      riskValue: "50",
    });
  });

  it("remembers last selected instrument and per-instrument entry/SL/TP levels", async () => {
    const db = makeDb();

    await saveLastSymbol("xauusd", db);
    expect(await loadLastSymbol(db)).toBe("XAUUSD");

    await saveInstrumentLevels("EURUSD", { entry: "1.1000", sl: "1.0950", tp: "1.1100" }, db);
    await saveInstrumentLevels("XAUUSD", { entry: "2000", sl: "1990", tp: "2030" }, db);

    expect(await loadInstrumentLevels("eurusd", db)).toEqual({
      entry: "1.1000",
      sl: "1.0950",
      tp: "1.1100",
    });
    expect(await loadInstrumentLevels("XAUUSD", db)).toEqual({
      entry: "2000",
      sl: "1990",
      tp: "2030",
    });
  });
});
