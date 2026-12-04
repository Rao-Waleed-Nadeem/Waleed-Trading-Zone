import { afterEach, describe, expect, it, vi } from "vitest";
import * as authResolver from "@/core/auth/resolver";
import * as journalService from "@/modules/journal/server/journalService";
import { GET, POST } from "./route";

const SAMPLE_CALC_SNAPSHOT = {
  symbol: "EURUSD",
  instrumentName: "Euro / US Dollar",
  accountName: "VebsonFX Live",
  accountCcy: "USD",
  balanceAtPlan: 1000,
  leverage: 100,
  riskMode: "percent" as const,
  riskValue: 1,
  contractSize: 100_000,
  pipSize: 0.0001,
  digits: 5,
  quoteCcy: "USD",
  fxRateUsed: 1,
  output: {
    direction: "LONG" as const,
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
    pipUnitLabel: "pips" as const,
    lossPerLot: 500,
    profitPerLot: 1000,
    pipValuePerLot: 10,
    margin: 22,
    effectiveLeverage: 2.2,
    breakevenWinRate: 33.33,
    fxRateUsed: 1,
    warnings: [],
  },
};

describe("/api/v1/trades", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects unauthenticated GET and POST requests with 401", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue(null);

    const getRes = await GET(new Request("http://localhost/api/v1/trades"));
    expect(getRes.status).toBe(401);

    const postRes = await POST(
      new Request("http://localhost/api/v1/trades", {
        method: "POST",
        body: JSON.stringify({}),
      })
    );
    expect(postRes.status).toBe(401);
  });

  it("validates payload and creates a planned trade with calc_snapshot", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const badRes = await POST(
      new Request("http://localhost/api/v1/trades", {
        method: "POST",
        body: JSON.stringify({ symbol: "EURUSD", entry: -1 }),
      })
    );
    expect(badRes.status).toBe(400);

    const createSpy = vi.spyOn(journalService, "createPlannedTradeForUser").mockResolvedValue({
      trade: {
        id: "00000000-0000-4000-8000-000000000101",
        tradingAccountId: "00000000-0000-4000-8000-000000000010",
        instrumentId: "00000000-0000-4000-8000-000000000020",
        symbol: "EURUSD",
        accountCcy: "USD",
        accountName: "VebsonFX Live",
        direction: "LONG",
        status: "planned",
        entry: 1.1,
        sl: 1.095,
        tp: 1.11,
        lots: 0.02,
        riskAmount: 10,
        riskPercent: 1,
        rr: 2,
        plannedAt: "2026-12-04T12:00:00.000Z",
        openedAt: null,
        closedAt: null,
        exitPrice: null,
        pnl: null,
        fees: 0,
        setup: null,
        notes: null,
        screenshots: [],
        calcSnapshot: SAMPLE_CALC_SNAPSHOT,
        createdAt: "2026-12-04T12:00:00.000Z",
        updatedAt: "2026-12-04T12:00:00.000Z",
      },
    });

    const okRes = await POST(
      new Request("http://localhost/api/v1/trades", {
        method: "POST",
        body: JSON.stringify({
          symbol: "EURUSD",
          direction: "LONG",
          entry: 1.1,
          sl: 1.095,
          tp: 1.11,
          lots: 0.02,
          riskAmount: 10,
          riskPercent: 1,
          rr: 2,
          calcSnapshot: SAMPLE_CALC_SNAPSHOT,
        }),
      })
    );

    expect(okRes.status).toBe(201);
    expect(createSpy).toHaveBeenCalledTimes(1);
  });
});
