import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { NotFoundError } from "./errors";
import { InMemoryRateLimiter } from "./rateLimit";
import { okResult, withHandler } from "./withHandler";

describe("withHandler", () => {
  it("validates query, body, and params with Zod and wraps success envelope", async () => {
    const handler = withHandler(
      {
        auth: "public",
        paramsSchema: z.object({ id: z.string().min(1) }),
        querySchema: z.object({ profile: z.string().default("default") }),
        bodySchema: z.object({ contractSize: z.number().positive() }),
      },
      ({ params, query, body }) =>
        okResult(
          { id: params.id, profile: query.profile, contractSize: body.contractSize },
          { status: 201, cached: false }
        )
    );

    const req = new Request("http://localhost/api/v1/instruments/xau?profile=vebson", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-request-id": "trace-abc-123",
      },
      body: JSON.stringify({ contractSize: 100 }),
    });

    const res = await handler(req, { params: Promise.resolve({ id: "xau" }) });
    expect(res.status).toBe(201);
    expect(res.headers.get("x-request-id")).toBe("trace-abc-123");
    expect(await res.json()).toEqual({
      ok: true,
      data: { id: "xau", profile: "vebson", contractSize: 100 },
      meta: { requestId: "trace-abc-123", cached: false },
    });
  });

  it("returns 400 VALIDATION_ERROR on invalid query or malformed JSON", async () => {
    const handler = withHandler(
      {
        bodySchema: z.object({ symbol: z.string().min(2) }),
      },
      ({ body }) => body
    );

    const badJsonReq = new Request("http://localhost/api/v1/test", {
      method: "POST",
      body: "{not json",
    });
    const res1 = await handler(badJsonReq);
    expect(res1.status).toBe(400);
    const json1 = (await res1.json()) as {
      ok: boolean;
      error: { code: string };
      meta: { requestId: string };
    };
    expect(json1.ok).toBe(false);
    expect(json1.error.code).toBe("VALIDATION_ERROR");
    expect(json1.meta.requestId).toBeTruthy();

    const badBodyReq = new Request("http://localhost/api/v1/test", {
      method: "POST",
      body: JSON.stringify({ symbol: "A" }),
    });
    const res2 = await handler(badBodyReq);
    expect(res2.status).toBe(400);
    const json2 = (await res2.json()) as { error: { code: string; details: unknown[] } };
    expect(json2.error.code).toBe("VALIDATION_ERROR");
    expect(json2.error.details.length).toBeGreaterThan(0);
  });

  it("enforces auth: 'user' and passes resolved session", async () => {
    const protectedHandler = withHandler(
      {
        auth: "user",
        authResolver: async (req) =>
          req.headers.get("authorization") === "Bearer valid"
            ? { userId: "user-1", source: "bearer" }
            : null,
      },
      ({ auth }) => ({ userId: auth?.userId })
    );

    const unauthRes = await protectedHandler(new Request("http://localhost/api/v1/me"));
    expect(unauthRes.status).toBe(401);
    const unauthBody = (await unauthRes.json()) as { error: { code: string } };
    expect(unauthBody.error.code).toBe("UNAUTHENTICATED");

    const authRes = await protectedHandler(
      new Request("http://localhost/api/v1/me", {
        headers: { authorization: "Bearer valid" },
      })
    );
    expect(authRes.status).toBe(200);
    expect(await authRes.json()).toMatchObject({
      ok: true,
      data: { userId: "user-1" },
    });
  });

  it("maps AppError and unexpected errors safely", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const notFoundHandler = withHandler({}, () => {
      throw new NotFoundError("Account not found");
    });
    const res404 = await notFoundHandler(new Request("http://localhost/api/v1/accounts/1"));
    expect(res404.status).toBe(404);
    expect(await res404.json()).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND", message: "Account not found" },
    });

    const crashHandler = withHandler({}, () => {
      throw new Error("secret connection string");
    });
    const res500 = await crashHandler(new Request("http://localhost/api/v1/crash"));
    expect(res500.status).toBe(500);
    expect(await res500.json()).toMatchObject({
      ok: false,
      error: { code: "INTERNAL", message: "Internal server error" },
    });
    expect(consoleSpy).toHaveBeenCalledOnce();
    consoleSpy.mockRestore();
  });

  it("enforces per-route rate limits and returns 429", async () => {
    const limiter = new InMemoryRateLimiter();
    const limitedHandler = withHandler(
      {
        rateLimit: { limit: 1, windowMs: 60_000, limiter, keyPrefix: "lookup" },
      },
      () => ({ ok: true })
    );

    const req = () =>
      new Request("http://localhost/api/v1/instruments/lookup", {
        headers: { "x-forwarded-for": "198.51.100.10" },
      });

    const first = await limitedHandler(req());
    expect(first.status).toBe(200);
    expect(first.headers.get("x-ratelimit-remaining")).toBe("0");

    const second = await limitedHandler(req());
    expect(second.status).toBe(429);
    expect(second.headers.get("retry-after")).toBeTruthy();
    expect(await second.json()).toMatchObject({
      ok: false,
      error: { code: "RATE_LIMITED" },
    });
  });

  it("rejects oversized JSON request payloads cleanly", async () => {
    const handler = withHandler(
      {
        bodySchema: z.object({ payload: z.string() }),
      },
      ({ body }) => body
    );

    const oversized = JSON.stringify({ payload: "x".repeat(270_000) });
    const res = await handler(
      new Request("http://localhost/api/v1/test", {
        method: "POST",
        body: oversized,
      })
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
  });
});
