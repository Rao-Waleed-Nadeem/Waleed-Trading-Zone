import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { calculateRisk, roundLotsToStep } from "./calculate";
import { createFxLookup } from "./fx";
import type { Instrument, RiskInput } from "./types";

const EURUSD: Instrument = {
  symbol: "EURUSD",
  name: "EUR/USD",
  assetClass: "forex",
  baseCcy: "EUR",
  quoteCcy: "USD",
  contractSize: 100000,
  pipSize: 0.0001,
  digits: 5,
  volumeMin: 0.01,
  volumeStep: 0.01,
  volumeMax: 100,
  verified: false,
};

const XAUUSD: Instrument = {
  symbol: "XAUUSD",
  name: "Gold / USD",
  assetClass: "metal",
  baseCcy: "XAU",
  quoteCcy: "USD",
  contractSize: 100,
  pipSize: 0.1,
  digits: 2,
  volumeMin: 0.01,
  volumeStep: 0.01,
  volumeMax: 50,
  verified: false,
};

const USDJPY: Instrument = {
  symbol: "USDJPY",
  name: "USD/JPY",
  assetClass: "forex",
  baseCcy: "USD",
  quoteCcy: "JPY",
  contractSize: 100000,
  pipSize: 0.01,
  digits: 3,
  volumeMin: 0.01,
  volumeStep: 0.01,
  volumeMax: 100,
  verified: false,
};

const BTCUSD: Instrument = {
  symbol: "BTCUSD",
  name: "Bitcoin / USD",
  assetClass: "crypto",
  baseCcy: "BTC",
  quoteCcy: "USD",
  contractSize: 1,
  pipSize: 1,
  digits: 2,
  volumeMin: 0.01,
  volumeStep: 0.01,
  volumeMax: 50,
  leverageCap: 20,
  verified: false,
};

const AAPL: Instrument = {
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
  leverageCap: 5,
  verified: false,
};

describe("Risk Engine — 8 Golden Cases (docs/02_CALCULATION_SPEC.md)", () => {
  it("Golden Case 1: EURUSD USD 1000 1% long -> 0.02 lots", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({}),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.direction).toBe("LONG");
    expect(res.data.slPips).toBeCloseTo(50, 8);
    expect(res.data.tpPips).toBeCloseTo(100, 8);
    expect(res.data.lossPerLot).toBeCloseTo(500, 8);
    expect(res.data.lots).toBe(0.02);
    expect(res.data.actualRisk).toBeCloseTo(10, 8);
    expect(res.data.potentialProfit).toBeCloseTo(20, 8);
    expect(res.data.rr).toBeCloseTo(2, 8);
    expect(res.data.pipUnitLabel).toBe("pips");
  });

  it("Golden Case 2: XAUUSD USD 10000 $100 long -> 0.10 lots", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 10000,
      leverage: 100,
      riskMode: "amount",
      riskValue: 100,
      entry: 2000,
      sl: 1990,
      tp: 2030,
      instrument: XAUUSD,
      fx: createFxLookup({}),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.direction).toBe("LONG");
    expect(res.data.lossPerLot).toBeCloseTo(1000, 8);
    expect(res.data.lots).toBe(0.1);
    expect(res.data.potentialProfit).toBeCloseTo(300, 8);
    expect(res.data.rr).toBeCloseTo(3, 8);
  });

  it("Golden Case 3: USDJPY USD 1000 $10 long (JPY/USD=1/150) -> 0.03 lots", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "amount",
      riskValue: 10,
      entry: 150,
      sl: 149.5,
      tp: 151,
      instrument: USDJPY,
      fx: createFxLookup({ JPY: 150 }),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.direction).toBe("LONG");
    expect(res.data.lossPerLot).toBeCloseTo(333.333333, 4);
    expect(res.data.lots).toBe(0.03);
  });

  it("Golden Case 4: BTCUSD USD 5000 $50 short -> 0.05 lots", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 5000,
      leverage: 100,
      riskMode: "amount",
      riskValue: 50,
      entry: 100000,
      sl: 101000,
      tp: 98000,
      instrument: BTCUSD,
      fx: createFxLookup({}),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.direction).toBe("SHORT");
    expect(res.data.lossPerLot).toBeCloseTo(1000, 8);
    expect(res.data.lots).toBe(0.05);
    expect(res.data.potentialProfit).toBeCloseTo(100, 8);
    expect(res.data.pipUnitLabel).toBe("points");
  });

  it("Golden Case 5: EURUSD USD 100 0.1% -> lots 0, BELOW_MIN_LOT, minLotRisk 5", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 100,
      leverage: 100,
      riskMode: "percent",
      riskValue: 0.1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({}),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.rawLots).toBeCloseTo(0.0002, 8);
    expect(res.data.lots).toBe(0);
    expect(res.data.minLotRisk).toBeCloseTo(5, 8);
    expect(res.data.minLotRiskPercent).toBeCloseTo(5, 8);
    expect(res.data.warnings.some((w) => w.code === "BELOW_MIN_LOT")).toBe(true);
  });

  it("Golden Case 6: EURUSD EUR 1000 account (fx(USD,EUR)=0.9) -> lossPerLot 450 EUR, lots 0.02", () => {
    const res = calculateRisk({
      accountCcy: "EUR",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({ EUR: 0.9 }),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.lossPerLot).toBeCloseTo(450, 8);
    expect(res.data.lots).toBe(0.02);
  });

  it("Golden Case 7: invalid ordering entry=1.10, sl=1.11, tp=1.12 -> INVALID_LEVELS", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.11,
      tp: 1.12,
      instrument: EURUSD,
      fx: createFxLookup({}),
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.code).toBe("INVALID_LEVELS");
  });

  it("Golden Case 8: EURUSD USD 1000 lev 1:100 -> margin 22 USD", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({}),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.margin).toBeCloseTo(22, 8);
  });
});

describe("Risk Engine — Edge Cases, Warnings & Validation", () => {
  it("rounds lots cleanly without IEEE-754 floor bugs", () => {
    expect(roundLotsToStep(0.29, 0.01)).toBe(0.29);
    expect(roundLotsToStep(0.07, 0.01)).toBe(0.07);
    expect(roundLotsToStep(0.029999999999999995, 0.01)).toBe(0.03);
    expect(roundLotsToStep(0.029999, 0.01)).toBe(0.02);
    expect(roundLotsToStep(0.19, 0.05)).toBe(0.15);
  });

  it("clamps oversized positions to volumeMax and emits CLAMPED_MAX_LOT", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 1_000_000,
      leverage: 500,
      riskMode: "percent",
      riskValue: 10,
      entry: 1.1,
      sl: 1.099,
      tp: 1.102,
      instrument: EURUSD,
      fx: createFxLookup({}),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.lots).toBe(100);
    expect(res.data.warnings.some((w) => w.code === "CLAMPED_MAX_LOT")).toBe(true);
  });

  it("supports exact volumeMin match without BELOW_MIN_LOT", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 500,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({}),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.lots).toBe(0.01);
    expect(res.data.warnings.some((w) => w.code === "BELOW_MIN_LOT")).toBe(false);
  });

  it("computes SHORT cross-currency trade (USDJPY on EUR account)", () => {
    const res = calculateRisk({
      accountCcy: "EUR",
      balance: 2000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 150,
      sl: 150.5,
      tp: 149,
      instrument: USDJPY,
      fx: createFxLookup({ EUR: 0.9, JPY: 150 }),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.direction).toBe("SHORT");
    // conv(JPY->EUR) = 0.9 / 150 = 0.006 -> lossPerLot = 0.5 * 100000 * 0.006 = 300 EUR
    expect(res.data.lossPerLot).toBeCloseTo(300, 8);
    // risk 20 EUR / 300 = 0.0666 -> floored to 0.06
    expect(res.data.lots).toBe(0.06);
  });

  it("treats USDT quote currency as USD parity for crypto", () => {
    const SOLUSDT: Instrument = {
      ...BTCUSD,
      symbol: "SOLUSDT",
      name: "Solana / USDT",
      baseCcy: "SOL",
      quoteCcy: "USDT",
    };

    const res = calculateRisk({
      accountCcy: "USD",
      balance: 1000,
      leverage: 20,
      riskMode: "amount",
      riskValue: 20,
      entry: 200,
      sl: 190,
      tp: 220,
      instrument: SOLUSDT,
      fx: () => null,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.fxRateUsed).toBe(1);
    expect(res.data.lots).toBe(2);
    expect(res.data.pipUnitLabel).toBe("points");
  });

  it("returns FX_UNAVAILABLE naming the missing pair when rate is missing", () => {
    const res = calculateRisk({
      accountCcy: "PKR",
      balance: 100000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({ EUR: 0.9 }),
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.code).toBe("FX_UNAVAILABLE");
    expect(res.error.missingPair).toBe("USD/PKR");
  });

  it("emits STALE_FX only when FX conversion is needed and age exceeds 10 minutes", () => {
    const fx = createFxLookup({ EUR: 0.9 });
    const crossStale = calculateRisk({
      accountCcy: "EUR",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx,
      fxAgeMs: 11 * 60 * 1000,
    });

    expect(crossStale.ok).toBe(true);
    if (crossStale.ok) {
      expect(crossStale.data.warnings.some((w) => w.code === "STALE_FX")).toBe(true);
    }

    const sameCcyStale = calculateRisk({
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx,
      fxAgeMs: 11 * 60 * 1000,
    });

    expect(sameCcyStale.ok).toBe(true);
    if (sameCcyStale.ok) {
      expect(sameCcyStale.data.warnings.some((w) => w.code === "STALE_FX")).toBe(false);
    }
  });

  it("flags RR_BELOW_1 when rr < 1 but avoids false warning on exact 1:1 float math", () => {
    const lowRr = calculateRisk({
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.09,
      tp: 1.105,
      instrument: EURUSD,
      fx: createFxLookup({}),
    });
    expect(lowRr.ok).toBe(true);
    if (lowRr.ok) {
      expect(lowRr.data.warnings.some((w) => w.code === "RR_BELOW_1")).toBe(true);
    }

    const exactOneToOne = calculateRisk({
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.105,
      instrument: EURUSD,
      fx: createFxLookup({}),
    });
    expect(exactOneToOne.ok).toBe(true);
    if (exactOneToOne.ok) {
      expect(exactOneToOne.data.rr).toBeCloseTo(1, 10);
      expect(exactOneToOne.data.warnings.some((w) => w.code === "RR_BELOW_1")).toBe(false);
    }
  });

  it("flags HIGH_RISK using default 2% and custom threshold", () => {
    const highDefault = calculateRisk({
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 3,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({}),
    });
    expect(highDefault.ok).toBe(true);
    if (highDefault.ok) {
      expect(highDefault.data.warnings.some((w) => w.code === "HIGH_RISK")).toBe(true);
    }

    const okCustom = calculateRisk({
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 3,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({}),
      highRiskPercentThreshold: 5,
    });
    expect(okCustom.ok).toBe(true);
    if (okCustom.ok) {
      expect(okCustom.data.warnings.some((w) => w.code === "HIGH_RISK")).toBe(false);
    }
  });

  it("warns RISK_EXCEEDS_BALANCE when fixed dollar risk > balance", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 500,
      leverage: 100,
      riskMode: "amount",
      riskValue: 600,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({}),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.warnings.some((w) => w.code === "RISK_EXCEEDS_BALANCE")).toBe(true);
  });

  it("warns LOW_FREE_MARGIN (>50% balance) and MARGIN_EXCEEDS_BALANCE (>100% balance) respecting leverageCap", () => {
    // BTCUSD leverageCap = 20 overrides account leverage 100
    const lowFreeMargin = calculateRisk({
      accountCcy: "USD",
      balance: 5000,
      leverage: 100,
      riskMode: "amount",
      riskValue: 150,
      entry: 100000,
      sl: 101000,
      tp: 98000,
      instrument: BTCUSD,
      fx: createFxLookup({}),
    });
    expect(lowFreeMargin.ok).toBe(true);
    if (lowFreeMargin.ok) {
      // 0.15 * 1 * 100000 / 20 = 750 (15%) -> wait: test >50% with 0.6 lots ($600 risk) => margin = 3000 (60%)
      expect(lowFreeMargin.data.effectiveLeverage).toBe(20);
    }

    const sixtyPct = calculateRisk({
      accountCcy: "USD",
      balance: 5000,
      leverage: 100,
      riskMode: "amount",
      riskValue: 600,
      entry: 100000,
      sl: 101000,
      tp: 98000,
      instrument: BTCUSD,
      fx: createFxLookup({}),
    });
    expect(sixtyPct.ok).toBe(true);
    if (sixtyPct.ok) {
      expect(sixtyPct.data.margin).toBeCloseTo(3000, 8);
      expect(sixtyPct.data.warnings.some((w) => w.code === "LOW_FREE_MARGIN")).toBe(true);
      expect(sixtyPct.data.warnings.some((w) => w.code === "MARGIN_EXCEEDS_BALANCE")).toBe(false);
    }

    const exceeds = calculateRisk({
      accountCcy: "USD",
      balance: 5000,
      leverage: 100,
      riskMode: "amount",
      riskValue: 1200,
      entry: 100000,
      sl: 101000,
      tp: 98000,
      instrument: BTCUSD,
      fx: createFxLookup({}),
    });
    expect(exceeds.ok).toBe(true);
    if (exceeds.ok) {
      expect(exceeds.data.margin).toBeCloseTo(6000, 8);
      expect(exceeds.data.warnings.some((w) => w.code === "MARGIN_EXCEEDS_BALANCE")).toBe(true);
      expect(exceeds.data.warnings.some((w) => w.code === "LOW_FREE_MARGIN")).toBe(false);
    }
  });

  it("handles stock integer shares and calculates pipValuePerLot and breakevenWinRate", () => {
    const res = calculateRisk({
      accountCcy: "USD",
      balance: 10000,
      leverage: 10,
      riskMode: "amount",
      riskValue: 100,
      entry: 200,
      sl: 195,
      tp: 215,
      instrument: AAPL,
      fx: createFxLookup({}),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.lots).toBe(20);
    expect(res.data.effectiveLeverage).toBe(5);
    expect(res.data.margin).toBeCloseTo(800, 8);
    expect(res.data.pipValuePerLot).toBeCloseTo(0.01, 8);
    expect(res.data.breakevenWinRate).toBeCloseTo(0.25, 8);
  });

  it("rejects non-finite, zero, negative, and >100% inputs", () => {
    const base: RiskInput = {
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({}),
    };

    const invalidCases: RiskInput[] = [
      { ...base, balance: 0 },
      { ...base, balance: Number.NaN },
      { ...base, leverage: -10 },
      { ...base, riskValue: 0 },
      { ...base, riskMode: "percent", riskValue: 101 },
      { ...base, entry: -1 },
      { ...base, accountCcy: " " },
      { ...base, instrument: { ...EURUSD, volumeMax: 0.001 } },
      { ...base, instrument: { ...EURUSD, digits: -1 } },
    ];

    for (const bad of invalidCases) {
      const res = calculateRisk(bad);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("INVALID_INPUT");
      }
    }
  });

  it("rejects all malformed SL/TP orderings with INVALID_LEVELS", () => {
    const base: RiskInput = {
      accountCcy: "USD",
      balance: 1000,
      leverage: 100,
      riskMode: "percent",
      riskValue: 1,
      entry: 1.1,
      sl: 1.095,
      tp: 1.11,
      instrument: EURUSD,
      fx: createFxLookup({}),
    };

    const badLevels = [
      { entry: 1.1, sl: 1.1, tp: 1.11 },
      { entry: 1.1, sl: 1.095, tp: 1.1 },
      { entry: 1.1, sl: 1.095, tp: 1.099 },
      { entry: 1.1, sl: 1.105, tp: 1.11 },
      { entry: 1.1, sl: 1.11, tp: 1.11 },
    ];

    for (const levels of badLevels) {
      const res = calculateRisk({ ...base, ...levels });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("INVALID_LEVELS");
      }
    }
  });
});

describe("Risk Engine — Purity & Performance Benchmark", () => {
  it("imports nothing from React, Next, DB, Zod, or server modules", () => {
    const engineDir = path.resolve(process.cwd(), "src/modules/risk-calculator/engine");
    const sourceFiles = readdirSync(engineDir).filter(
      (file) => file.endsWith(".ts") && !file.endsWith(".test.ts")
    );

    expect(sourceFiles.length).toBeGreaterThanOrEqual(4);

    const forbiddenPatterns = [
      /from\s+["']react/,
      /from\s+["']next/,
      /from\s+["']drizzle/,
      /from\s+["']zod/,
      /from\s+["']@\/core/,
      /from\s+["']node:/,
    ];

    for (const file of sourceFiles) {
      const contents = readFileSync(path.join(engineDir, file), "utf8");
      for (const pattern of forbiddenPatterns) {
        expect(contents).not.toMatch(pattern);
      }
    }
  });

  it("computes 100,000 calculations in under 200 ms", () => {
    const fx = createFxLookup({ EUR: 0.9, JPY: 150 });
    const inputs: RiskInput[] = [
      {
        accountCcy: "USD",
        balance: 1000,
        leverage: 100,
        riskMode: "percent",
        riskValue: 1,
        entry: 1.1,
        sl: 1.095,
        tp: 1.11,
        instrument: EURUSD,
        fx,
      },
      {
        accountCcy: "USD",
        balance: 1000,
        leverage: 100,
        riskMode: "amount",
        riskValue: 10,
        entry: 150,
        sl: 149.5,
        tp: 151,
        instrument: USDJPY,
        fx,
      },
      {
        accountCcy: "USD",
        balance: 5000,
        leverage: 100,
        riskMode: "amount",
        riskValue: 50,
        entry: 100000,
        sl: 101000,
        tp: 98000,
        instrument: BTCUSD,
        fx,
      },
    ];

    // Warm up JIT briefly before measuring 100k iterations
    for (let i = 0; i < 1000; i += 1) {
      calculateRisk(inputs[i % inputs.length]!);
    }

    const start = performance.now();
    let totalLots = 0;
    for (let i = 0; i < 100_000; i += 1) {
      const res = calculateRisk(inputs[i % inputs.length]!);
      if (res.ok) {
        totalLots += res.data.lots;
      }
    }
    const elapsedMs = performance.now() - start;

    expect(totalLots).toBeGreaterThan(0);
    console.info(`100k risk calculations completed in ${elapsedMs.toFixed(2)} ms`);
    expect(elapsedMs).toBeLessThan(200);
  });
});
