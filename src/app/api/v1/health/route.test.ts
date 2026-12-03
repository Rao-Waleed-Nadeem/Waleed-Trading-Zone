import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/v1/health", () => {
  it("returns the standard success envelope", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");

    const body = (await response.json()) as {
      ok: boolean;
      data: {
        status: string;
        version: string;
        region: string;
        timestamp: string;
      };
      meta: {
        requestId: string;
        cached: boolean;
      };
    };

    expect(body.ok).toBe(true);
    expect(body.data.status).toBe("ok");
    expect(typeof body.data.version).toBe("string");
    expect(typeof body.data.region).toBe("string");
    expect(Number.isNaN(Date.parse(body.data.timestamp))).toBe(false);
    expect(typeof body.meta.requestId).toBe("string");
    expect(body.meta.requestId.length).toBeGreaterThan(0);
    expect(body.meta.cached).toBe(false);
  });
});
