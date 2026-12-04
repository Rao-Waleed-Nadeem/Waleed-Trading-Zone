import { afterEach, describe, expect, it, vi } from "vitest";
import * as fxService from "@/modules/prices/server/fxService";
import { POST } from "./route";

describe("POST /api/v1/risk/calculate", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("mirrors Golden Case 1 (EURUSD 0.02 lots) synchronously with seed lookup", async () => {
    const res = await POST(
      new Request("http://localhost/api/v1/risk/calculate", {
        method: "POST",
        body: JSON.stringify({
          accountCcy: "USD",
          balance: 1000,
          leverage: 100,
          riskMode: "percent",
          riskValue: 1,
          entry: 1.1,
          sl: 1.095,
          tp: 1.11,
          instrument: { symbol: "EURUSD" },
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      data: {
        lots: number;
        direction: string;
        actualRisk: number;
        potentialProfit: number;
        rr: number;
      };
    };
    expect(json.ok).toBe(true);
    expect(json.data.lots).toBe(0.02);
    expect(json.data.direction).toBe("LONG");
    expect(json.data.actualRisk).toBeCloseTo(10, 6);
    expect(json.data.potentialProfit).toBeCloseTo(20, 6);
    expect(json.data.rr).toBeCloseTo(2, 6);
  });

  it("supports inline broker spec overrides & server FX rates for cross-currency accounts", async () => {
    vi.spyOn(fxService, "getUsdFxRates").mockResolvedValue({
      base: "USD",
      rates: { USD: 1, JPY: 150 },
      asOf: new Date().toISOString(),
      source: "frankfurter",
      cached: true,
    });

    const res = await POST(
      new Request("http://localhost/api/v1/risk/calculate", {
        method: "POST",
        body: JSON.stringify({
          accountCcy: "JPY",
          balance: 150000,
          leverage: 100,
          riskMode: "percent",
          riskValue: 1,
          entry: 2600,
          sl: 2590,
          tp: 2620,
          instrument: {
            symbol: "XAUUSD",
            assetClass: "metal",
            quoteCcy: "USD",
            contractSize: 10,
            pipSize: 0.01,
            digits: 2,
            volumeMin: 0.01,
            volumeStep: 0.01,
            volumeMax: 100,
          },
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; data: { lots: number } };
    expect(json.ok).toBe(true);
    // Risk = 1500 JPY = $10; lossPerLot (CS=10, $10 move) = $100 -> 0.10 lots
    expect(json.data.lots).toBe(0.1);
  });

  it("returns 400 VALIDATION_ERROR on invalid SL/TP ordering and 404 on unknown symbol ref", async () => {
    const badLevelsRes = await POST(
      new Request("http://localhost/api/v1/risk/calculate", {
        method: "POST",
        body: JSON.stringify({
          accountCcy: "USD",
          balance: 1000,
          leverage: 100,
          riskMode: "percent",
          riskValue: 1,
          entry: 1.1,
          sl: 1.11,
          tp: 1.12,
          instrument: { symbol: "EURUSD" },
        }),
      })
    );
    expect(badLevelsRes.status).toBe(400);

    const unknownRes = await POST(
      new Request("http://localhost/api/v1/risk/calculate", {
        method: "POST",
        body: JSON.stringify({
          accountCcy: "USD",
          balance: 1000,
          leverage: 100,
          riskMode: "percent",
          riskValue: 1,
          entry: 100,
          sl: 95,
          tp: 115,
          instrument: { symbol: "UNKNOWN_XYZ" },
        }),
      })
    );
    expect(unknownRes.status).toBe(404);
  });
});
