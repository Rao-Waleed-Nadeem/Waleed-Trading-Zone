import { afterEach, describe, expect, it, vi } from "vitest";
import * as authResolver from "@/core/auth/resolver";
import * as catalogService from "@/modules/instruments/server/catalogService";
import { DELETE, PATCH } from "./route";

describe("/api/v1/instruments/[id]", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates UUID id and updates instrument specs + verified flag via PATCH", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const badRes = await PATCH(
      new Request("http://localhost/api/v1/instruments/bad-id", {
        method: "PATCH",
        body: JSON.stringify({ verified: true }),
      }),
      { params: Promise.resolve({ id: "bad-id" }) }
    );
    expect(badRes.status).toBe(400);

    const instId = "00000000-0000-4000-8000-000000000222";
    const spy = vi.spyOn(catalogService, "updateUserInstrument").mockResolvedValue({
      id: instId,
      symbol: "XAUUSD",
      name: "Gold / US Dollar",
      assetClass: "metal",
      quoteCcy: "USD",
      contractSize: 100,
      pipSize: 0.01,
      digits: 2,
      volumeMin: 0.01,
      volumeStep: 0.01,
      volumeMax: 100,
      source: "seed",
      verified: true,
    });

    const okRes = await PATCH(
      new Request(`http://localhost/api/v1/instruments/${instId}`, {
        method: "PATCH",
        body: JSON.stringify({ pipSize: 0.01, verified: true }),
      }),
      { params: Promise.resolve({ id: instId }) }
    );
    expect(okRes.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(
      "00000000-0000-4000-8000-000000000001",
      instId,
      expect.objectContaining({ pipSize: 0.01, verified: true })
    );
  });

  it("soft-deletes user-owned instrument via DELETE", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });
    const instId = "00000000-0000-4000-8000-000000000222";
    vi.spyOn(catalogService, "softDeleteUserInstrument").mockResolvedValue({
      deletedId: instId,
    });

    const res = await DELETE(
      new Request(`http://localhost/api/v1/instruments/${instId}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: instId }) }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { deletedId: string } };
    expect(body.data.deletedId).toBe(instId);
  });
});
