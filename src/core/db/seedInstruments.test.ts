import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { AppDatabase } from "./client";
import { parseSeedFile, seedInstruments } from "./seedInstruments";

describe("instrument seed parser and upserter", () => {
  it("parses and validates data/instruments.seed.json cleanly", () => {
    const raw = JSON.parse(
      readFileSync(path.resolve(process.cwd(), "data/instruments.seed.json"), "utf8")
    ) as unknown;
    const items = parseSeedFile(raw);

    expect(items.length).toBeGreaterThanOrEqual(60);
    expect(items.every((item) => item.verified === true)).toBe(true);
    expect(items.some((item) => item.symbol === "EURUSD" && item.verified === true)).toBe(true);
    expect(items.some((item) => item.symbol === "USDHUF" && item.pipSize === 0.01)).toBe(true);
    expect(items.some((item) => item.symbol === "XAUUSD" && item.assetClass === "metal")).toBe(
      true
    );
    expect(items.some((item) => item.symbol === "BTCUSD" && item.assetClass === "crypto")).toBe(
      true
    );
  });

  it("rejects duplicate symbols after normalization", () => {
    const sample = {
      version: 1,
      instruments: [
        {
          symbol: "eurusd",
          name: "EUR/USD",
          assetClass: "forex",
          baseCcy: "EUR",
          quoteCcy: "USD",
          contractSize: 100000,
          pipSize: 0.0001,
          digits: 5,
          volumeMin: 0.01,
          volumeStep: 0.01,
          volumeMax: 100,
        },
        {
          symbol: "EURUSD",
          name: "EUR/USD duplicate",
          assetClass: "forex",
          baseCcy: "EUR",
          quoteCcy: "USD",
          contractSize: 100000,
          pipSize: 0.0001,
          digits: 5,
          volumeMin: 0.01,
          volumeStep: 0.01,
          volumeMax: 100,
        },
      ],
    };

    expect(() => parseSeedFile(sample)).toThrow(/Duplicate symbol/);
  });

  it("performs idempotent upserts for each parsed instrument", async () => {
    const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn(() => ({ onConflictDoUpdate }));
    const insert = vi.fn(() => ({ values }));
    const fakeDb = { insert } as unknown as AppDatabase;

    const items = parseSeedFile({
      version: 1,
      instruments: [
        {
          symbol: "EURUSD",
          name: "EUR/USD",
          assetClass: "forex",
          baseCcy: "EUR",
          quoteCcy: "USD",
          contractSize: 100000,
          pipSize: 0.0001,
          digits: 5,
          volumeMin: 0.01,
          volumeStep: 0.01,
          volumeMax: 100,
        },
      ],
    });

    const result = await seedInstruments(fakeDb, items);
    expect(result).toEqual({ count: 1 });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(onConflictDoUpdate).toHaveBeenCalledTimes(1);
  });
});
