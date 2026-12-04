import { describe, expect, it, vi } from "vitest";
import {
  CircuitBreaker,
  CircuitOpenError,
  fetchWithTimeoutAndRetry,
  TtlMemoryCache,
  UpstreamHttpError,
} from "./resilience";

describe("CircuitBreaker", () => {
  it("opens after 3 consecutive failures, stays open for 60s, and recovers via half-open", async () => {
    let currentTime = 1_000_000;
    const breaker = new CircuitBreaker({
      name: "frankfurter",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
      now: () => currentTime,
    });

    const failingOp = vi.fn().mockRejectedValue(new Error("timeout"));

    for (let i = 0; i < 3; i += 1) {
      await expect(breaker.execute(failingOp)).rejects.toThrow("timeout");
    }

    expect(breaker.getState()).toBe("open");
    expect(failingOp).toHaveBeenCalledTimes(3);

    // Within 60s window: short-circuits without invoking operation
    currentTime += 59_000;
    await expect(breaker.execute(failingOp)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(failingOp).toHaveBeenCalledTimes(3);

    // At 60s: transitions to half-open and allows probe
    currentTime += 1_000;
    expect(breaker.getState()).toBe("half-open");

    const okOp = vi.fn().mockResolvedValue("ok");
    await expect(breaker.execute(okOp)).resolves.toBe("ok");
    expect(breaker.getState()).toBe("closed");
    expect(breaker.getFailureCount()).toBe(0);
  });

  it("re-opens if half-open probe fails", async () => {
    let currentTime = 0;
    const breaker = new CircuitBreaker({
      name: "yahoo",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
      now: () => currentTime,
    });

    const failingOp = vi.fn().mockRejectedValue(new Error("down"));
    for (let i = 0; i < 3; i += 1) {
      await expect(breaker.execute(failingOp)).rejects.toThrow("down");
    }

    currentTime += 60_000;
    expect(breaker.getState()).toBe("half-open");
    await expect(breaker.execute(failingOp)).rejects.toThrow("down");
    expect(breaker.getState()).toBe("open");
  });
});

describe("fetchWithTimeoutAndRetry", () => {
  it("retries once on 5xx and succeeds on second attempt", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const res = await fetchWithTimeoutAndRetry("https://example.test/api", undefined, {
      provider: "test",
      timeoutMs: 1_000,
      retries: 1,
      retryDelayMs: 0,
      fetchImpl: mockFetch,
    });

    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-retryable 404 or 451 responses", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("blocked", { status: 451 }));

    await expect(
      fetchWithTimeoutAndRetry("https://example.test/api", undefined, {
        provider: "binance",
        timeoutMs: 1_000,
        retries: 1,
        retryDelayMs: 0,
        fetchImpl: mockFetch,
      })
    ).rejects.toBeInstanceOf(UpstreamHttpError);

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("aborts and throws when upstream hangs past timeout", async () => {
    const mockFetch = vi.fn<typeof fetch>((_url, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason ?? new Error("aborted"));
        });
      });
    });

    await expect(
      fetchWithTimeoutAndRetry("https://example.test/slow", undefined, {
        provider: "slow-upstream",
        timeoutMs: 25,
        retries: 1,
        retryDelayMs: 0,
        fetchImpl: mockFetch,
      })
    ).rejects.toThrow(/timed out/i);

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

describe("TtlMemoryCache", () => {
  it("returns cached entry before expiry and null after expiry", () => {
    let nowMs = 10_000;
    const cache = new TtlMemoryCache<string, { val: number }>(() => nowMs);
    cache.set("fx", { val: 150 }, 60_000);

    expect(cache.getFresh("fx")).toEqual({ val: 150 });
    nowMs += 59_999;
    expect(cache.getFresh("fx")).toEqual({ val: 150 });
    nowMs += 1;
    expect(cache.getFresh("fx")).toBeNull();
  });
});
