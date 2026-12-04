import { describe, expect, it } from "vitest";
import { planAccountLwwMerge } from "./accountService";
import type { TradingAccount } from "../types";

function makeAccount(overrides: Partial<TradingAccount> & { id: string }): TradingAccount {
  return {
    name: "Main",
    currency: "USD",
    balance: 1000,
    leverage: 100,
    defaultRiskMode: "percent",
    defaultRiskValue: 1,
    brokerProfileId: null,
    isDefault: false,
    archivedAt: null,
    clientUpdatedAt: "2026-12-04T10:00:00.000Z",
    createdAt: "2026-12-04T09:00:00.000Z",
    updatedAt: "2026-12-04T10:00:00.000Z",
    ...overrides,
  };
}

describe("planAccountLwwMerge", () => {
  it("inserts new client accounts, updates only when client timestamp is newer, and keeps a single default", () => {
    const idSharedNewerOnClient = "00000000-0000-4000-8000-000000000001";
    const idSharedNewerOnServer = "00000000-0000-4000-8000-000000000002";
    const idLocalOnly = "00000000-0000-4000-8000-000000000003";

    const serverAccounts: TradingAccount[] = [
      makeAccount({
        id: idSharedNewerOnClient,
        name: "Old Client Name",
        balance: 1000,
        isDefault: true,
        clientUpdatedAt: "2026-12-04T10:00:00.000Z",
      }),
      makeAccount({
        id: idSharedNewerOnServer,
        name: "Server Updated Name",
        balance: 2500,
        isDefault: false,
        clientUpdatedAt: "2026-12-04T12:00:00.000Z",
      }),
    ];

    const clientAccounts: TradingAccount[] = [
      makeAccount({
        id: idSharedNewerOnClient,
        name: "Newer Client Name",
        balance: 1500,
        isDefault: false,
        clientUpdatedAt: "2026-12-04T11:30:00.000Z",
      }),
      makeAccount({
        id: idSharedNewerOnServer,
        name: "Stale Client Name",
        balance: 1200,
        isDefault: false,
        clientUpdatedAt: "2026-12-04T10:30:00.000Z",
      }),
      makeAccount({
        id: idLocalOnly,
        name: "New Local Account",
        balance: 5000,
        isDefault: true,
        clientUpdatedAt: "2026-12-04T13:00:00.000Z",
      }),
    ];

    const plan = planAccountLwwMerge(clientAccounts, serverAccounts);

    expect(plan.toInsert.map((a) => a.id)).toEqual([idLocalOnly]);
    expect(plan.toUpdate.map((a) => a.id)).toEqual([idSharedNewerOnClient]);
    expect(plan.resolvedDefaultId).toBe(idLocalOnly);
  });
});
