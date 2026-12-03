import { describe, expect, it } from "vitest";
import { InstrumentSearchIndex } from "./search";
import { BUNDLED_SEED_INSTRUMENTS } from "./seed";

describe("InstrumentSearchIndex (Fuse.js + exact/prefix ranking)", () => {
  const index = new InstrumentSearchIndex(BUNDLED_SEED_INSTRUMENTS);

  it("returns XAUUSD as top hit for 'xau' in under 5 ms", () => {
    // Warm up JIT once (simulating an already-mounted picker), then measure lookup latency
    for (const q of ["eur", "gbp", "jpy", "btc", "gold", "oil"]) {
      index.search(q, { limit: 10 });
    }

    const start = performance.now();
    const results = index.search("xau", { limit: 10 });
    const elapsedMs = performance.now() - start;

    expect(results.length).toBeGreaterThan(0);
    expect(results[0]?.symbol).toBe("XAUUSD");
    console.info(`Search "xau" completed in ${elapsedMs.toFixed(3)} ms`);
    expect(elapsedMs).toBeLessThan(5);
  });

  it("supports fuzzy search by name, partial symbol, and assetClass filter", () => {
    const goldHits = index.search("gold");
    expect(goldHits.some((item) => item.symbol === "XAUUSD")).toBe(true);

    const cryptoHits = index.search("btc", { assetClass: "crypto" });
    expect(cryptoHits.some((item) => item.symbol === "BTCUSD")).toBe(true);
    expect(cryptoHits.every((item) => item.assetClass === "crypto")).toBe(true);

    const forexOnly = index.search("", { assetClass: "forex", limit: 5 });
    expect(forexOnly).toHaveLength(5);
    expect(forexOnly.every((item) => item.assetClass === "forex")).toBe(true);
  });

  it("ranks exact symbol match ahead of prefix matches", () => {
    const hits = index.search("EURUSD");
    expect(hits[0]?.symbol).toBe("EURUSD");
  });
});
