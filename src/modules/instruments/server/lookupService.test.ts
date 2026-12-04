import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderUnavailableError } from "@/core/http/errors";
import { resetBinanceLookupCacheForTests } from "../providers/binanceLookup";
import { lookupInstrumentsOnline, resetLookupServiceForTests } from "./lookupService";

describe("lookupInstrumentsOnline", () => {
  afterEach(() => {
    resetLookupServiceForTests();
    resetBinanceLookupCacheForTests();
    vi.restoreAllMocks();
  });

  it("merges Yahoo + Binance candidates for SOLUSD and computes stock specs for AAPL", async () => {
    const mockFetch = vi.fn<typeof fetch>((input) => {
      const url = typeof input === "string" ? input : input.toString();

      if (url.includes("finance.yahoo.com/v1/finance/search")) {
        if (url.includes("AAPL")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                quotes: [
                  {
                    symbol: "AAPL",
                    shortname: "Apple Inc.",
                    quoteType: "EQUITY",
                    exchange: "NMS",
                    exchDisp: "NASDAQ",
                  },
                ],
              }),
              { status: 200 }
            )
          );
        }

        return Promise.resolve(
          new Response(
            JSON.stringify({
              quotes: [
                {
                  symbol: "SOL-USD",
                  shortname: "Solana USD",
                  quoteType: "CRYPTOCURRENCY",
                  currency: "USD",
                },
              ],
            }),
            { status: 200 }
          )
        );
      }

      if (url.includes("exchangeInfo")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              symbols: [
                { symbol: "SOLUSDT", status: "TRADING", baseAsset: "SOL", quoteAsset: "USDT" },
                { symbol: "BTCUSDT", status: "TRADING", baseAsset: "BTC", quoteAsset: "USDT" },
              ],
            }),
            { status: 200 }
          )
        );
      }

      return Promise.resolve(new Response("not found", { status: 404 }));
    });

    const aaplRes = await lookupInstrumentsOnline("AAPL", {
      fetchImpl: mockFetch,
      twelveDataKey: undefined,
    });
    expect(aaplRes.candidates[0]).toMatchObject({
      symbol: "AAPL",
      name: "Apple Inc.",
      assetClass: "stock",
      quoteCcy: "USD",
      yahooSymbol: "AAPL",
      needsVerification: true,
      proposedSpec: {
        contractSize: 1,
        pipSize: 0.01,
        digits: 2,
        volumeMin: 1,
        volumeStep: 1,
      },
    });

    const solRes = await lookupInstrumentsOnline("SOLUSD", {
      fetchImpl: mockFetch,
      twelveDataKey: undefined,
    });
    expect(solRes.candidates[0]).toMatchObject({
      symbol: "SOLUSD",
      assetClass: "crypto",
      quoteCcy: "USD",
      yahooSymbol: "SOL-USD",
      binanceSymbol: "SOLUSDT",
      needsVerification: true,
      proposedSpec: {
        contractSize: 1,
        pipSize: 0.01,
        volumeMin: 0.01,
        volumeStep: 0.01,
      },
    });
  });

  it("degrades with partial warnings if one provider fails, and throws ProviderUnavailableError when all fail", async () => {
    const partialFetch = vi.fn<typeof fetch>((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("finance.yahoo.com")) {
        return Promise.resolve(new Response("down", { status: 503 }));
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            symbols: [
              { symbol: "SOLUSDT", status: "TRADING", baseAsset: "SOL", quoteAsset: "USDT" },
            ],
          }),
          { status: 200 }
        )
      );
    });

    const partialRes = await lookupInstrumentsOnline("SOL", {
      fetchImpl: partialFetch,
      twelveDataKey: undefined,
    });
    expect(partialRes.candidates[0]?.symbol).toBe("SOLUSD");
    expect(partialRes.warnings?.length).toBe(1);

    const totalOutageFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));
    await expect(
      lookupInstrumentsOnline("AAPL", {
        fetchImpl: totalOutageFetch,
        twelveDataKey: undefined,
      })
    ).rejects.toBeInstanceOf(ProviderUnavailableError);
  });
});
