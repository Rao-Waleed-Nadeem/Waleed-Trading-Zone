import { afterEach, describe, expect, it, vi } from "vitest";
import * as authResolver from "@/core/auth/resolver";
import * as accountService from "@/modules/accounts/server/accountService";
import { GET, POST } from "./route";

describe("/api/v1/accounts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects unauthenticated GET and POST requests with 401", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue(null);

    const getRes = await GET(new Request("http://localhost/api/v1/accounts"));
    expect(getRes.status).toBe(401);

    const postRes = await POST(
      new Request("http://localhost/api/v1/accounts", {
        method: "POST",
        body: JSON.stringify({
          name: "VebsonFX Live",
          currency: "usd",
          balance: 1000,
          leverage: 100,
          defaultRiskMode: "percent",
          defaultRiskValue: 1,
        }),
      })
    );
    expect(postRes.status).toBe(401);
  });

  it("lists accounts for authenticated user", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    vi.spyOn(accountService, "listAccountsForUser").mockResolvedValue({
      accounts: [
        {
          id: "00000000-0000-4000-8000-000000000010",
          name: "VebsonFX Live",
          currency: "USD",
          balance: 1000,
          leverage: 100,
          defaultRiskMode: "percent",
          defaultRiskValue: 1,
          isDefault: true,
          createdAt: "2026-12-04T10:00:00.000Z",
          updatedAt: "2026-12-04T10:00:00.000Z",
        },
      ],
      balanceEvents: [],
    });

    const res = await GET(new Request("http://localhost/api/v1/accounts"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: { accounts: Array<{ name: string }> };
    };
    expect(body.ok).toBe(true);
    expect(body.data.accounts[0]?.name).toBe("VebsonFX Live");
  });

  it("validates payload and creates account with opening deposit event", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const badRes = await POST(
      new Request("http://localhost/api/v1/accounts", {
        method: "POST",
        body: JSON.stringify({
          name: "Bad",
          currency: "USD",
          balance: -50,
          leverage: 100,
          defaultRiskMode: "percent",
          defaultRiskValue: 1,
        }),
      })
    );
    expect(badRes.status).toBe(400);

    const createSpy = vi.spyOn(accountService, "createAccountForUser").mockResolvedValue({
      account: {
        id: "00000000-0000-4000-8000-000000000011",
        name: "Prop Demo",
        currency: "EUR",
        balance: 2500,
        leverage: 100,
        defaultRiskMode: "percent",
        defaultRiskValue: 1,
        isDefault: true,
        createdAt: "2026-12-04T10:00:00.000Z",
        updatedAt: "2026-12-04T10:00:00.000Z",
      },
      balanceEvent: {
        id: "00000000-0000-4000-8000-000000000099",
        tradingAccountId: "00000000-0000-4000-8000-000000000011",
        delta: 2500,
        balanceAfter: 2500,
        reason: "deposit",
        createdAt: "2026-12-04T10:00:00.000Z",
        updatedAt: "2026-12-04T10:00:00.000Z",
      },
    });

    const res = await POST(
      new Request("http://localhost/api/v1/accounts", {
        method: "POST",
        body: JSON.stringify({
          name: "Prop Demo",
          currency: "eur",
          balance: 2500,
          leverage: 100,
          defaultRiskMode: "percent",
          defaultRiskValue: 1,
        }),
      })
    );
    expect(res.status).toBe(201);
    expect(createSpy).toHaveBeenCalledWith(
      "00000000-0000-4000-8000-000000000001",
      expect.objectContaining({ currency: "EUR", balance: 2500 })
    );
  });
});
