import { afterEach, describe, expect, it, vi } from "vitest";
import { logger, sanitizeForLog, sanitizeString } from "./logger";

describe("Sentry-free structured logger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("redacts database credentials inside strings", () => {
    const raw = "Failed connecting to postgres://myuser:supersecret@ep-host.neon.tech/neondb";
    expect(sanitizeString(raw)).toBe(
      "Failed connecting to postgres://[REDACTED]@ep-host.neon.tech/neondb"
    );
  });

  it("redacts sensitive headers and keys recursively", () => {
    const cleaned = sanitizeForLog({
      event: "auth_check",
      authorization: "Bearer secret-jwt",
      cookie: "authjs.session=xyz",
      nested: {
        auth_secret: "1234567890abcdef",
        safeField: "ok",
      },
    }) as Record<string, unknown>;

    expect(cleaned.authorization).toBe("[REDACTED]");
    expect(cleaned.cookie).toBe("[REDACTED]");
    expect((cleaned.nested as Record<string, unknown>).auth_secret).toBe("[REDACTED]");
    expect((cleaned.nested as Record<string, unknown>).safeField).toBe("ok");
  });

  it("writes structured single-line JSON via console methods", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    logger.error({
      event: "api.error",
      requestId: "req-1",
      method: "POST",
      path: "/api/v1/accounts",
      status: 500,
      message: "postgres://user:pass@host/db failed",
    });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(String(errorSpy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(logged.level).toBe("error");
    expect(logged.requestId).toBe("req-1");
    expect(logged.message).toBe("postgres://[REDACTED]@host/db failed");
  });
});
