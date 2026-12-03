import { describe, expect, it } from "vitest";
import { BUNDLED_SEED_INSTRUMENTS } from "../seed";
import {
  computeCatalogEtag,
  getFullCatalog,
  matchesIfNoneMatch,
  queryCatalogInstruments,
} from "./catalogService";

describe("catalogService", () => {
  it("falls back to bundled seed search when db is null", async () => {
    const results = await queryCatalogInstruments({ query: "xau", limit: 5 }, null);
    expect(results[0]?.symbol).toBe("XAUUSD");

    const catalog = await getFullCatalog(null);
    expect(catalog.count).toBe(BUNDLED_SEED_INSTRUMENTS.length);
    expect(catalog.etag).toMatch(/^"[a-f0-9]{16}"$/);
  });

  it("computes deterministic ETags and matches strong/weak/wildcard If-None-Match headers", () => {
    const subset = BUNDLED_SEED_INSTRUMENTS.slice(0, 5);
    const etagA = computeCatalogEtag(subset);
    const etagB = computeCatalogEtag(subset);
    expect(etagA).toBe(etagB);

    expect(matchesIfNoneMatch(etagA, etagA)).toBe(true);
    expect(matchesIfNoneMatch(`W/${etagA}`, etagA)).toBe(true);
    expect(matchesIfNoneMatch(`"other", ${etagA}`, etagA)).toBe(true);
    expect(matchesIfNoneMatch("*", etagA)).toBe(true);
    expect(matchesIfNoneMatch('"mismatch"', etagA)).toBe(false);
    expect(matchesIfNoneMatch(null, etagA)).toBe(false);
  });
});
