import { afterEach, describe, expect, it, vi } from "vitest";
import * as authResolver from "@/core/auth/resolver";
import * as accountService from "@/modules/accounts/server/accountService";
import { POST } from "./route";

describe("POST /api/v1/sync", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requires authenticated user (401 when logged out)", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue(null);

    const res = await POST(
      new Request("http://localhost/api/v1/sync", {
        method: "POST",
        body: JSON.stringify({ accounts: [], balanceEvents: [] }),
      })
    );
    expect(res.status).toBe(401);
  });

  it("syncs local accounts and balance events for authenticated user", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const syncSpy = vi.spyOn(accountService, "syncUserData").mockResolvedValue({
      accounts: [],
      balanceEvents: [],
      syncedAt: "2026-12-04T10:15:00.000Z",
    });

    const res = await POST(
      new Request("http://localhost/api/v1/sync", {
        method: "POST",
        body: JSON.stringify({ accounts: [], balanceEvents: [] }),
      })
    );
    expect(res.status).toBe(200);
    expect(syncSpy).toHaveBeenCalledOnce();
  });
});
