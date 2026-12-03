import { describe, expect, it } from "vitest";
import { createFxLookup, isUsdParityCurrency, normalizeCurrency, resolveFxCurrency } from "./fx";

describe("FX helper", () => {
  it("normalizes currency codes and handles USD/USDT parity", () => {
    expect(normalizeCurrency(" eur ")).toBe("EUR");
    expect(isUsdParityCurrency("USDT")).toBe(true);
    expect(isUsdParityCurrency("USD")).toBe(false);
    expect(resolveFxCurrency("usdt")).toBe("USD");
  });

  it("computes same-currency, direct, inverse, and cross FX rates synchronously", () => {
    const fx = createFxLookup({ EUR: 0.9, JPY: 150, GBP: 0.78 });

    expect(fx("USD", "USD")).toBe(1);
    expect(fx("USDT", "USD")).toBe(1);
    expect(fx("EUR", "EUR")).toBe(1);
    expect(fx("USD", "EUR")).toBeCloseTo(0.9, 10);
    expect(fx("JPY", "USD")).toBeCloseTo(1 / 150, 10);
    expect(fx("EUR", "GBP")).toBeCloseTo(0.78 / 0.9, 10);
  });

  it("returns null for missing or non-positive rates", () => {
    const fx = createFxLookup({ EUR: 0.9, BAD: 0, NEG: -1, INF: Number.POSITIVE_INFINITY });

    expect(fx("PKR", "USD")).toBeNull();
    expect(fx("USD", "PKR")).toBeNull();
    expect(fx("BAD", "USD")).toBeNull();
    expect(fx("NEG", "USD")).toBeNull();
    expect(fx("INF", "USD")).toBeNull();
    expect(fx("", "USD")).toBeNull();
  });

  it("applies manual direct and inverse FX overrides cleanly", () => {
    const fx = createFxLookup(
      { JPY: 150, EUR: 0.9 },
      {
        "USD/JPY": 152,
        "PKR/USD": 0.0036,
      }
    );

    expect(fx("JPY", "USD")).toBeCloseTo(1 / 152, 10);
    expect(fx("PKR", "USD")).toBeCloseTo(0.0036, 10);
    expect(fx("USD", "EUR")).toBeCloseTo(0.9, 10);
  });
});
