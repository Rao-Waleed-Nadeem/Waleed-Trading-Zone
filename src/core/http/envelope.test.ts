import { describe, expect, it } from "vitest";
import { fail, jsonError, jsonOk, ok } from "./envelope";

describe("HTTP response envelope", () => {
  it("builds a success envelope with default cached=false", () => {
    const payload = ok({ lots: 0.02 }, { requestId: "req-1" });
    expect(payload).toEqual({
      ok: true,
      data: { lots: 0.02 },
      meta: { requestId: "req-1", cached: false },
    });
  });

  it("builds a failure envelope with requestId", () => {
    const payload = fail(
      { code: "NOT_FOUND", message: "Missing instrument" },
      { requestId: "req-2" }
    );
    expect(payload).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "Missing instrument" },
      meta: { requestId: "req-2" },
    });
  });

  it("creates jsonOk Response with X-Request-Id and custom status/headers", async () => {
    const res = jsonOk(
      { status: "ok" },
      {
        requestId: "req-3",
        cached: true,
        status: 201,
        headers: { "Cache-Control": "public, s-maxage=60" },
        meta: { source: "cache" },
      }
    );

    expect(res.status).toBe(201);
    expect(res.headers.get("x-request-id")).toBe("req-3");
    expect(res.headers.get("cache-control")).toBe("public, s-maxage=60");
    expect(await res.json()).toEqual({
      ok: true,
      data: { status: "ok" },
      meta: { requestId: "req-3", cached: true, source: "cache" },
    });
  });

  it("creates jsonError Response with status and X-Request-Id", async () => {
    const res = jsonError(
      { code: "RATE_LIMITED", message: "Too fast" },
      { requestId: "req-4", status: 429, headers: { "Retry-After": "30" } }
    );

    expect(res.status).toBe(429);
    expect(res.headers.get("x-request-id")).toBe("req-4");
    expect(res.headers.get("retry-after")).toBe("30");
    expect(await res.json()).toEqual({
      ok: false,
      error: { code: "RATE_LIMITED", message: "Too fast" },
      meta: { requestId: "req-4" },
    });
  });
});
