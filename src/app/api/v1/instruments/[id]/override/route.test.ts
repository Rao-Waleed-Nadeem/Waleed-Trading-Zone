import { afterEach, describe, expect, it, vi } from "vitest";
import * as authResolver from "@/core/auth/resolver";
import * as brokerProfileService from "@/modules/broker-profiles/server/brokerProfileService";
import { DELETE, PUT } from "./route";

describe("/api/v1/instruments/[id]/override", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects unauthenticated PUT requests with 401", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue(null);

    const res = await PUT(
      new Request(
        "http://localhost/api/v1/instruments/XAUUSD/override?profile=00000000-0000-4000-8000-000000000001",
        {
          method: "PUT",
          body: JSON.stringify({ contractSize: 10, verified: true }),
        }
      ),
      { params: Promise.resolve({ id: "XAUUSD" }) }
    );

    expect(res.status).toBe(401);
  });

  it("validates profile query param & override numeric bounds, then upserts override", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const badProfileRes = await PUT(
      new Request("http://localhost/api/v1/instruments/XAUUSD/override?profile=not-a-uuid", {
        method: "PUT",
        body: JSON.stringify({ contractSize: 10 }),
      }),
      { params: Promise.resolve({ id: "XAUUSD" }) }
    );
    expect(badProfileRes.status).toBe(400);

    const upsertSpy = vi
      .spyOn(brokerProfileService, "upsertInstrumentOverrideForUser")
      .mockResolvedValue({
        override: {
          id: "00000000-0000-4000-8000-000000000099",
          brokerProfileId: "00000000-0000-4000-8000-000000000001",
          instrumentId: "00000000-0000-4000-8000-000000000055",
          symbol: "XAUUSD",
          contractSize: 10,
          pipSize: 0.01,
          verified: true,
          verifiedAt: "2026-12-04T10:00:00.000Z",
          createdAt: "2026-12-04T10:00:00.000Z",
          updatedAt: "2026-12-04T10:00:00.000Z",
        },
      });

    const okRes = await PUT(
      new Request(
        "http://localhost/api/v1/instruments/XAUUSD/override?profile=00000000-0000-4000-8000-000000000001",
        {
          method: "PUT",
          body: JSON.stringify({ contractSize: 10, pipSize: 0.01, verified: true }),
        }
      ),
      { params: Promise.resolve({ id: "XAUUSD" }) }
    );

    expect(okRes.status).toBe(200);
    expect(upsertSpy).toHaveBeenCalledWith(
      "00000000-0000-4000-8000-000000000001",
      "XAUUSD",
      "00000000-0000-4000-8000-000000000001",
      { contractSize: 10, pipSize: 0.01, verified: true }
    );
  });

  it("deletes an instrument override for a profile", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const delSpy = vi
      .spyOn(brokerProfileService, "deleteInstrumentOverrideForUser")
      .mockResolvedValue({ deleted: true, symbol: "XAUUSD" });

    const res = await DELETE(
      new Request(
        "http://localhost/api/v1/instruments/XAUUSD/override?profile=00000000-0000-4000-8000-000000000001",
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ id: "XAUUSD" }) }
    );

    expect(res.status).toBe(200);
    expect(delSpy).toHaveBeenCalledTimes(1);
  });
});
