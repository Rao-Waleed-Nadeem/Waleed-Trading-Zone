import { describe, expect, it } from "vitest";
import { extractClientIp, InMemoryRateLimiter } from "./rateLimit";

describe("InMemoryRateLimiter", () => {
  it("allows up to limit requests and blocks subsequent ones until window expires", () => {
    const limiter = new InMemoryRateLimiter();
    const rule = { limit: 2, windowMs: 10_000 };

    const r1 = limiter.consume("prices:1.2.3.4", rule, 1000);
    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(1);

    const r2 = limiter.consume("prices:1.2.3.4", rule, 2000);
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);

    const r3 = limiter.consume("prices:1.2.3.4", rule, 3000);
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);
    expect(r3.retryAfterSeconds).toBe(8);

    // Window expired at t = 11000
    const r4 = limiter.consume("prices:1.2.3.4", rule, 11_000);
    expect(r4.allowed).toBe(true);
    expect(r4.remaining).toBe(1);
  });

  it("prunes expired buckets when maxEntries is reached", () => {
    const limiter = new InMemoryRateLimiter(2);
    const rule = { limit: 1, windowMs: 1000 };

    limiter.consume("a", rule, 0);
    limiter.consume("b", rule, 0);
    expect(limiter.size).toBe(2);

    limiter.consume("c", rule, 2000);
    expect(limiter.size).toBe(1);
  });

  it("extracts client IP from x-forwarded-for or x-real-ip", () => {
    const req1 = new Request("http://localhost/test", {
      headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" },
    });
    expect(extractClientIp(req1)).toBe("203.0.113.5");

    const req2 = new Request("http://localhost/test", {
      headers: { "x-real-ip": "198.51.100.7" },
    });
    expect(extractClientIp(req2)).toBe("198.51.100.7");

    const req3 = new Request("http://localhost/test");
    expect(extractClientIp(req3)).toBe("unknown");
  });
});
