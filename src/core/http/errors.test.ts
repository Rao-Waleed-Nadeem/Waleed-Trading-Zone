import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  AppError,
  ForbiddenError,
  InternalError,
  mapErrorToHttp,
  NotFoundError,
  ProviderUnavailableError,
  RateLimitedError,
  UnauthenticatedError,
  ValidationError,
} from "./errors";

describe("HTTP error classes and mapping", () => {
  it("maps each standard AppError subclass to its canonical status code", () => {
    expect(mapErrorToHttp(new ValidationError("bad input"))).toMatchObject({
      status: 400,
      isUnexpected: false,
      body: { code: "VALIDATION_ERROR", message: "bad input" },
    });

    expect(mapErrorToHttp(new UnauthenticatedError())).toMatchObject({
      status: 401,
      isUnexpected: false,
      body: { code: "UNAUTHENTICATED" },
    });

    expect(mapErrorToHttp(new ForbiddenError())).toMatchObject({
      status: 403,
      isUnexpected: false,
      body: { code: "FORBIDDEN" },
    });

    expect(mapErrorToHttp(new NotFoundError("Instrument missing"))).toMatchObject({
      status: 404,
      isUnexpected: false,
      body: { code: "NOT_FOUND", message: "Instrument missing" },
    });

    expect(mapErrorToHttp(new RateLimitedError("Slow down", 12))).toMatchObject({
      status: 429,
      isUnexpected: false,
      headers: { "Retry-After": "12" },
      body: { code: "RATE_LIMITED", message: "Slow down" },
    });

    expect(mapErrorToHttp(new ProviderUnavailableError())).toMatchObject({
      status: 502,
      isUnexpected: true,
      body: { code: "PROVIDER_UNAVAILABLE" },
    });

    expect(mapErrorToHttp(new InternalError())).toMatchObject({
      status: 500,
      isUnexpected: true,
      body: { code: "INTERNAL" },
    });
  });

  it("maps ZodError to 400 VALIDATION_ERROR with field details", () => {
    const schema = z.object({
      symbol: z.string().min(1),
      risk: z.number().positive(),
    });
    const result = schema.safeParse({ symbol: "", risk: -1 });
    expect(result.success).toBe(false);
    if (result.success) return;

    const mapped = mapErrorToHttp(result.error);
    expect(mapped.status).toBe(400);
    expect(mapped.isUnexpected).toBe(false);
    expect(mapped.body.code).toBe("VALIDATION_ERROR");
    expect(mapped.body.details).toHaveLength(2);
    expect(mapped.body.details?.[0]?.path).toBe("symbol");
    expect(mapped.body.details?.[1]?.path).toBe("risk");
  });

  it("maps SyntaxError to 400 VALIDATION_ERROR", () => {
    const mapped = mapErrorToHttp(new SyntaxError("Unexpected token"));
    expect(mapped).toEqual({
      status: 400,
      isUnexpected: false,
      body: {
        code: "VALIDATION_ERROR",
        message: "Invalid JSON request body",
      },
    });
  });

  it("hides internal details on unknown errors", () => {
    const mapped = mapErrorToHttp(new Error("db password leaked"));
    expect(mapped).toEqual({
      status: 500,
      isUnexpected: true,
      body: {
        code: "INTERNAL",
        message: "Internal server error",
      },
    });
  });

  it("preserves custom headers and details on AppError", () => {
    const err = new AppError({
      code: "VALIDATION_ERROR",
      message: "Invalid order levels",
      details: [{ path: "sl", message: "Must be below entry for long" }],
      headers: { "X-Custom": "1" },
    });
    const mapped = mapErrorToHttp(err);
    expect(mapped.headers).toEqual({ "X-Custom": "1" });
    expect(mapped.body.details).toEqual([{ path: "sl", message: "Must be below entry for long" }]);
  });
});
