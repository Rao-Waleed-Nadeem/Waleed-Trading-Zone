import { afterEach, describe, expect, it, vi } from "vitest";
import * as authResolver from "@/core/auth/resolver";
import * as brokerProfileService from "@/modules/broker-profiles/server/brokerProfileService";
import { GET, PATCH, POST } from "./route";

describe("/api/v1/broker-profiles", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects unauthenticated GET, POST, PATCH requests with 401", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue(null);

    const getRes = await GET(new Request("http://localhost/api/v1/broker-profiles"));
    expect(getRes.status).toBe(401);

    const postRes = await POST(
      new Request("http://localhost/api/v1/broker-profiles", {
        method: "POST",
        body: JSON.stringify({ name: "Broker B" }),
      })
    );
    expect(postRes.status).toBe(401);

    const patchRes = await PATCH(
      new Request("http://localhost/api/v1/broker-profiles", {
        method: "PATCH",
        body: JSON.stringify({ id: "00000000-0000-4000-8000-000000000010", name: "Renamed" }),
      })
    );
    expect(patchRes.status).toBe(401);
  });

  it("lists broker profiles and overrides for authenticated user", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    vi.spyOn(brokerProfileService, "listBrokerProfilesForUser").mockResolvedValue({
      profiles: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          name: "VebsonFX",
          notes: "webtrading.vebsonfx.com",
          isDefault: true,
          createdAt: "2026-12-04T10:00:00.000Z",
          updatedAt: "2026-12-04T10:00:00.000Z",
        },
      ],
      overrides: [],
    });

    const res = await GET(new Request("http://localhost/api/v1/broker-profiles"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: { profiles: Array<{ name: string; isDefault: boolean }> };
    };
    expect(body.ok).toBe(true);
    expect(body.data.profiles[0]?.name).toBe("VebsonFX");
    expect(body.data.profiles[0]?.isDefault).toBe(true);
  });

  it("validates payload and creates a broker profile", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const badRes = await POST(
      new Request("http://localhost/api/v1/broker-profiles", {
        method: "POST",
        body: JSON.stringify({ name: "   " }),
      })
    );
    expect(badRes.status).toBe(400);

    const createSpy = vi
      .spyOn(brokerProfileService, "createBrokerProfileForUser")
      .mockResolvedValue({
        profile: {
          id: "00000000-0000-4000-8000-000000000020",
          name: "Cent Account",
          notes: "10x micro contract",
          isDefault: false,
          createdAt: "2026-12-04T10:00:00.000Z",
          updatedAt: "2026-12-04T10:00:00.000Z",
        },
      });

    const okRes = await POST(
      new Request("http://localhost/api/v1/broker-profiles", {
        method: "POST",
        body: JSON.stringify({
          name: "Cent Account",
          notes: "10x micro contract",
        }),
      })
    );
    expect(okRes.status).toBe(201);
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it("updates a broker profile via PATCH using query ?id= or body.id", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const missingIdRes = await PATCH(
      new Request("http://localhost/api/v1/broker-profiles", {
        method: "PATCH",
        body: JSON.stringify({ name: "No ID" }),
      })
    );
    expect(missingIdRes.status).toBe(400);

    const updateSpy = vi
      .spyOn(brokerProfileService, "updateBrokerProfileForUser")
      .mockResolvedValue({
        profile: {
          id: "00000000-0000-4000-8000-000000000020",
          name: "VebsonFX Live",
          isDefault: true,
          createdAt: "2026-12-04T10:00:00.000Z",
          updatedAt: "2026-12-04T10:05:00.000Z",
        },
      });

    const res = await PATCH(
      new Request(
        "http://localhost/api/v1/broker-profiles?id=00000000-0000-4000-8000-000000000020",
        {
          method: "PATCH",
          body: JSON.stringify({ name: "VebsonFX Live", isDefault: true }),
        }
      )
    );
    expect(res.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000020",
      { name: "VebsonFX Live", isDefault: true }
    );
  });
});
