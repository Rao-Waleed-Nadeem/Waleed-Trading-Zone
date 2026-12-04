import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderUnavailableError } from "@/core/http/errors";
import { FX_CACHE_TTL_MS, getUsdFxRates, resetFxServiceForTests } from "./fxService";

describe("fxService", () => {
  afterEach(() => {
    resetFxServiceForTests();
    vi.restoreAllMocks();
  });

  it("fetches Frankfurter USD rates, adds USD=1, and caches for 60s", async () => {
    let nowMs = 1_700_000_000_000;
    resetFxServiceForTests(() => nowMs);

    const mockFetch = vi.fn<typeof fetch>().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            amount: 1,
            base: "USD",
            date: "2026-12-03",
            rates: { EUR: 0.9, GBP: 0.78, JPY: 150.25 },
          }),
          { status: 200 }
        )
      )
    );

    const first = await getUsdFxRates({
      fetchImpl: mockFetch,
      now: () => new Date(nowMs),
    });

    expect(first.base).toBe("USD");
    expect(first.source).toBe("frankfurter");
    expect(first.cached).toBe(false);
    expect(first.rates.USD).toBe(1);
    expect(first.rates.EUR).toBe(0.9);
    expect(first.rates.JPY).toBe(150.25);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Within 60s TTL -> serves cached without hitting fetch
    nowMs += FX_CACHE_TTL_MS - 1_000;
    const second = await getUsdFxRates({
      fetchImpl: mockFetch,
      now: () => new Date(nowMs),
    });
    expect(second.cached).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Past 60s TTL -> refreshes
    nowMs += 2_000;
    const third = await getUsdFxRates({
      fetchImpl: mockFetch,
      now: () => new Date(nowMs),
    });
    expect(third.cached).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("falls back to open-er-api when Frankfurter fails", async () => {
    const mockFetch = vi.fn<typeof fetch>((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("frankfurter")) {
        return Promise.resolve(new Response("down", { status: 503 }));
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            result: "success",
            base_code: "USD",
            rates: { USD: 1, EUR: 0.92, GBP: 0.79, JPY: 151.0 },
          }),
          { status: 200 }
        )
      );
    });

    const result = await getUsdFxRates({
      fetchImpl: mockFetch,
      now: () => new Date("2026-12-04T10:00:00.000Z"),
    });

    expect(result.source).toBe("open-er-api");
    expect(result.rates.EUR).toBe(0.92);
    expect(result.rates.USD).toBe(1);
  });

  it("throws ProviderUnavailableError when all upstream FX providers fail", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error("network offline"));

    await expect(
      getUsdFxRates({
        fetchImpl: mockFetch,
      })
    ).rejects.toBeInstanceOf(ProviderUnavailableError);
  });
});
