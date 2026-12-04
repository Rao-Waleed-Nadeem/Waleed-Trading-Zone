import { afterEach, describe, expect, it, vi } from "vitest";
import * as authResolver from "@/core/auth/resolver";
import * as journalService from "@/modules/journal/server/journalService";
import { PATCH } from "./route";

describe("PATCH /api/v1/trades/[id]", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requires exitPrice when closing a trade and returns trade + balanceEvent", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const tradeId = "00000000-0000-4000-8000-000000000101";

    const missingExitRes = await PATCH(
      new Request(`http://localhost/api/v1/trades/${tradeId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "closed" }),
      }),
      { params: Promise.resolve({ id: tradeId }) }
    );
    expect(missingExitRes.status).toBe(400);

    const updateSpy = vi.spyOn(journalService, "updateTradeForUser").mockResolvedValue({
      trade: {
        id: tradeId,
        tradingAccountId: "00000000-0000-4000-8000-000000000010",
        instrumentId: "00000000-0000-4000-8000-000000000020",
        symbol: "EURUSD",
        accountCcy: "USD",
        accountName: "VebsonFX Live",
        direction: "LONG",
        status: "closed",
        entry: 1.1,
        sl: 1.095,
        tp: 1.11,
        lots: 0.02,
        riskAmount: 10,
        riskPercent: 1,
        rr: 2,
        plannedAt: "2026-12-04T12:00:00.000Z",
        openedAt: "2026-12-04T12:05:00.000Z",
        closedAt: "2026-12-04T12:30:00.000Z",
        exitPrice: 1.11,
        pnl: 20,
        fees: 0,
        setup: null,
        notes: null,
        screenshots: [],
        calcSnapshot: {
          symbol: "EURUSD",
          instrumentName: "Euro / US Dollar",
          accountName: "VebsonFX Live",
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
        createdAt: "2026-12-04T12:00:00.000Z",
        updatedAt: "2026-12-04T12:30:00.000Z",
      },
      account: null,
      balanceEvent: {
        id: "00000000-0000-4000-8000-000000000201",
        tradingAccountId: "00000000-0000-4000-8000-000000000010",
        delta: 20,
        balanceAfter: 1020,
        reason: "trade",
        tradeId,
        note: "EURUSD LONG 0.02 lots closed @ 1.11",
        createdAt: "2026-12-04T12:30:00.000Z",
        updatedAt: "2026-12-04T12:30:00.000Z",
      },
    });

    const okRes = await PATCH(
      new Request(`http://localhost/api/v1/trades/${tradeId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "closed", exitPrice: 1.11 }),
      }),
      { params: Promise.resolve({ id: tradeId }) }
    );

    expect(okRes.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith("00000000-0000-4000-8000-000000000001", tradeId, {
      status: "closed",
      exitPrice: 1.11,
    });
  });
});
