import { describe, expect, it } from "vitest";
import { computeTradePnl, computeTradePnlFromSnapshot } from "./pnl";

describe("computeTradePnl", () => {
  it("computes LONG TP hit P&L matching Golden Case 1 (+20.00 USD)", () => {
    const pnl = computeTradePnl({
      direction: "LONG",
      entry: 1.1,
      exitPrice: 1.11,
      lots: 0.02,
      contractSize: 100_000,
      fxRateUsed: 1,
    });
    expect(pnl).toBe(20);
  });

  it("computes SHORT loss and deducts trading fees", () => {
    // SHORT EURUSD Entry 1.1000, Exit 1.1050 => -$10 gross - $1.50 fee = -$11.50
    const pnl = computeTradePnl({
      direction: "SHORT",
      entry: 1.1,
      exitPrice: 1.105,
      lots: 0.02,
      contractSize: 100_000,
      fxRateUsed: 1,
      fees: 1.5,
    });
    expect(pnl).toBe(-11.5);
  });

  it("uses snapshot contractSize & cross-currency fxRateUsed accurately", () => {
    // USDJPY SHORT: Entry 150.00, Exit 149.00 (+1.00 JPY move), 0.10 lot, CS=100000, fx=1/150 => +66.67 USD
    const pnl = computeTradePnlFromSnapshot({
      direction: "SHORT",
      entry: 150,
      exitPrice: 149,
      lots: 0.1,
      snapshot: {
        contractSize: 100_000,
        fxRateUsed: 1 / 150,
      },
    });
    expect(pnl).toBe(66.67);
  });

  it("throws on invalid non-positive exitPrice", () => {
    expect(() =>
      computeTradePnl({
        direction: "LONG",
        entry: 1.1,
        exitPrice: 0,
        lots: 0.02,
        contractSize: 100_000,
        fxRateUsed: 1,
      })
    ).toThrow(/Invalid numeric inputs/);
  });
});
