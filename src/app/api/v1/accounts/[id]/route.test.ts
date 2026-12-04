import { afterEach, describe, expect, it, vi } from "vitest";
import * as authResolver from "@/core/auth/resolver";
import * as accountService from "@/modules/accounts/server/accountService";
import { DELETE, PATCH } from "./route";

describe("/api/v1/accounts/[id]", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates UUID path param and delegates PATCH with balance adjustment", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const invalidIdRes = await PATCH(
      new Request("http://localhost/api/v1/accounts/not-a-uuid", {
        method: "PATCH",
        body: JSON.stringify({ balance: 1500 }),
      }),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(invalidIdRes.status).toBe(400);

    const accountId = "00000000-0000-4000-8000-000000000010";
    const updateSpy = vi.spyOn(accountService, "updateAccountForUser").mockResolvedValue({
      account: {
        id: accountId,
        name: "Live",
        currency: "USD",
        balance: 1500,
        leverage: 100,
        defaultRiskMode: "percent",
        defaultRiskValue: 1,
        isDefault: true,
        createdAt: "2026-12-04T10:00:00.000Z",
        updatedAt: "2026-12-04T10:05:00.000Z",
      },
      balanceEvent: {
        id: "00000000-0000-4000-8000-000000000099",
        tradingAccountId: accountId,
        delta: 500,
        balanceAfter: 1500,
        reason: "deposit",
        createdAt: "2026-12-04T10:05:00.000Z",
        updatedAt: "2026-12-04T10:05:00.000Z",
      },
    });

    const okRes = await PATCH(
      new Request(`http://localhost/api/v1/accounts/${accountId}`, {
        method: "PATCH",
        body: JSON.stringify({ balance: 1500, balanceEventReason: "deposit" }),
      }),
      { params: Promise.resolve({ id: accountId }) }
    );
    expect(okRes.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(
      "00000000-0000-4000-8000-000000000001",
      accountId,
      expect.objectContaining({ balance: 1500, balanceEventReason: "deposit" })
    );
  });

  it("archives account on DELETE", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const accountId = "00000000-0000-4000-8000-000000000010";
    vi.spyOn(accountService, "archiveAccountForUser").mockResolvedValue({
      archivedId: accountId,
    });

    const res = await DELETE(
      new Request(`http://localhost/api/v1/accounts/${accountId}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: accountId }) }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { archivedId: string } };
    expect(body.data.archivedId).toBe(accountId);
  });
});
