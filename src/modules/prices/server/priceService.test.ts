import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderUnavailableError } from "@/core/http/errors";
import { getPricesForSymbols, PRICE_CACHE_TTL_MS, resetPriceServiceForTests } from "./priceService";

describe("priceService", () => {
  afterEach(() => {
    resetPriceServiceForTests();
    vi.restoreAllMocks();
  });

  it("fetches Yahoo Finance chart price for EURUSD/XAUUSD and caches for 5s", async () => {
    let nowMs = 1_700_000_000_000;
    resetPriceServiceForTests(() => nowMs);

    const mockFetch = vi.fn<typeof fetch>().mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("EURUSD%3DX")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              chart: {
                result: [{ meta: { regularMarketPrice: 1.1025, regularMarketTime: 1700000000 } }],
                error: null,
              },
            }),
            { status: 200 }
          )
        );
      }
      if (url.includes("GC%3DF")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              chart: {
                result: [{ meta: { regularMarketPrice: 2650.5, regularMarketTime: 1700000000 } }],
                error: null,
              },
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(new Response("not found", { status: 404 }));
    });

    const first = await getPricesForSymbols(["EURUSD", "XAUUSD"], {
      fetchImpl: mockFetch,
      now: () => new Date(nowMs),
      twelveDataKey: undefined,
    });

    expect(first.prices).toHaveLength(2);
    expect(first.prices[0]).toMatchObject({ symbol: "EURUSD", price: 1.1025, source: "yahoo" });
    expect(first.prices[1]).toMatchObject({ symbol: "XAUUSD", price: 2650.5, source: "yahoo" });
    expect(first.source).toBe("yahoo");
    expect(first.allFromCache).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // Within 5s TTL -> cached
    nowMs += PRICE_CACHE_TTL_MS - 500;
    const second = await getPricesForSymbols(["EURUSD", "XAUUSD"], {
      fetchImpl: mockFetch,
      now: () => new Date(nowMs),
      twelveDataKey: undefined,
    });
    expect(second.allFromCache).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("falls back from Yahoo to Binance for BTCUSD when Yahoo fails", async () => {
    const mockFetch = vi.fn<typeof fetch>((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("finance.yahoo.com")) {
        return Promise.resolve(new Response("rate limited", { status: 429 }));
      }
      if (url.includes("api.binance.com")) {
        return Promise.resolve(
          new Response(JSON.stringify({ symbol: "BTCUSDT", price: "96420.50" }), { status: 200 })
        );
      }
      return Promise.resolve(new Response("not found", { status: 404 }));
    });

    const result = await getPricesForSymbols(["BTCUSD"], {
      fetchImpl: mockFetch,
      now: () => new Date("2026-12-04T10:00:00.000Z"),
      twelveDataKey: undefined,
    });

    expect(result.prices[0]).toMatchObject({
      symbol: "BTCUSD",
      price: 96420.5,
      source: "binance",
      providerSymbol: "BTCUSDT",
    });
  });

  it("uses Twelve Data fallback when configured and primary providers fail", async () => {
    const mockFetch = vi.fn<typeof fetch>((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("api.twelvedata.com")) {
        return Promise.resolve(new Response(JSON.stringify({ price: "150.42" }), { status: 200 }));
      }
      return Promise.resolve(new Response("upstream unavailable", { status: 503 }));
    });

    const result = await getPricesForSymbols(["USDJPY"], {
      fetchImpl: mockFetch,
      twelveDataKey: "demo-test-key",
      now: () => new Date("2026-12-04T10:00:00.000Z"),
    });

    expect(result.prices[0]).toMatchObject({
      symbol: "USDJPY",
      price: 150.42,
      source: "twelvedata",
      providerSymbol: "USD/JPY",
    });
  });

  it("throws ProviderUnavailableError when all providers fail for all symbols", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));

    await expect(
      getPricesForSymbols(["EURUSD"], {
        fetchImpl: mockFetch,
        twelveDataKey: undefined,
      })
    ).rejects.toBeInstanceOf(ProviderUnavailableError);
  });

  it("returns valid quotes alongside errors for partial multi-symbol failures", async () => {
    const mockFetch = vi.fn<typeof fetch>((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("EURUSD%3DX")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              chart: { result: [{ meta: { regularMarketPrice: 1.09 } }], error: null },
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(new Response("not found", { status: 404 }));
    });

    const result = await getPricesForSymbols(["EURUSD", "UNKNOWNXYZ"], {
      fetchImpl: mockFetch,
      twelveDataKey: undefined,
    });

    expect(result.prices).toHaveLength(1);
    expect(result.prices[0]?.symbol).toBe("EURUSD");
    expect(result.errors).toHaveLength(1);
    expect(result.errors?.[0]?.symbol).toBe("UNKNOWNXYZ");
  });
});
