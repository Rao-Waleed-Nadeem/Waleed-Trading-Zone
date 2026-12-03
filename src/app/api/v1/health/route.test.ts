import { afterEach, describe, expect, it, vi } from "vitest";
import * as dbClient from "@/core/db/client";
import { GET } from "./route";

describe("GET /api/v1/health", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns db ok when database ping succeeds", async () => {
    vi.spyOn(dbClient, "pingDatabase").mockResolvedValue({ status: "ok", latencyMs: 14 });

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
        db: { status: string; latencyMs?: number };
        timestamp: string;
      };
      meta: {
        requestId: string;
        cached: boolean;
      };
    };

    expect(body.ok).toBe(true);
    expect(body.data.status).toBe("ok");
    expect(body.data.db).toEqual({ status: "ok", latencyMs: 14 });
    expect(typeof body.data.version).toBe("string");
    expect(typeof body.data.region).toBe("string");
    expect(Number.isNaN(Date.parse(body.data.timestamp))).toBe(false);
    expect(body.meta.requestId).toBe("health-check-1");
    expect(body.meta.cached).toBe(false);
  });

  it("returns 503 degraded when database ping fails", async () => {
    vi.spyOn(dbClient, "pingDatabase").mockResolvedValue({
      status: "error",
      message: "timeout",
    });

    const response = await GET(new Request("http://localhost/api/v1/health"));
    expect(response.status).toBe(503);
    const body = (await response.json()) as {
      ok: boolean;
      data: { status: string; db: { status: string; message?: string } };
    };
    expect(body.ok).toBe(true);
    expect(body.data.status).toBe("degraded");
    expect(body.data.db).toEqual({ status: "error", message: "timeout" });
  });
});
