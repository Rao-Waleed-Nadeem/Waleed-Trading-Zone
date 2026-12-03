import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/v1/health", () => {
  it("returns the standard success envelope via withHandler", async () => {
    const req = new Request("http://localhost/api/v1/health", {
      headers: { "x-request-id": "health-check-1" },
    });
    const response = await GET(req);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("health-check-1");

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
    expect(body.meta.requestId).toBe("health-check-1");
    expect(body.meta.cached).toBe(false);
  });
});
