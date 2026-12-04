import { describe, expect, it } from "vitest";
import { defaultsFor } from "./defaults";
import { normalizeYahooSearchQuote } from "./yahooLookup";

describe("defaultsFor & provider normalization", () => {
  it("computes standard default specs across asset classes per 04_API_SPEC", () => {
    expect(defaultsFor("forex", "EURUSD", "USD")).toEqual({
      contractSize: 100_000,
      pipSize: 0.0001,
      digits: 5,
      volumeMin: 0.01,
      volumeStep: 0.01,
      volumeMax: 100,
    });

    expect(defaultsFor("forex", "USDJPY", "JPY")).toEqual({
      contractSize: 100_000,
      pipSize: 0.01,
      digits: 3,
      volumeMin: 0.01,
      volumeStep: 0.01,
      volumeMax: 100,
    });

    expect(defaultsFor("metal", "XAUUSD", "USD").contractSize).toBe(100);
    expect(defaultsFor("metal", "XAGUSD", "USD").contractSize).toBe(5_000);
    expect(defaultsFor("index", "US30", "USD")).toMatchObject({
      contractSize: 1,
      pipSize: 1.0,
      volumeStep: 0.1,
    });
    expect(defaultsFor("crypto", "SOLUSD", "USD")).toMatchObject({
      contractSize: 1,
      volumeMin: 0.01,
      volumeStep: 0.01,
    });
    expect(defaultsFor("stock", "AAPL", "USD")).toEqual({
      contractSize: 1,
      pipSize: 0.01,
      digits: 2,
      volumeMin: 1,
      volumeStep: 1,
      volumeMax: 10_000,
    });
  });

  it("normalizes Yahoo short PKR=X forex pairs cleanly to USDPKR", () => {
    const normalized = normalizeYahooSearchQuote(
      {
        symbol: "PKR=X",
        shortname: "USD/PKR",
        quoteType: "CURRENCY",
        exchange: "CCY",
      },
      "USDPKR"
    );

    expect(normalized).toMatchObject({
      symbol: "USDPKR",
      name: "USD/PKR",
      assetClass: "forex",
      baseCcy: "USD",
      quoteCcy: "PKR",
      yahooSymbol: "PKR=X",
    });
  });
});
