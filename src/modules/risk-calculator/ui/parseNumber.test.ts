import { describe, expect, it } from "vitest";
import { countStepDecimals, formatLotSize, formatMoney, parseDecimalInput } from "./parseNumber";

describe("parseNumber UI helpers", () => {
  it("parses standard decimals, comma decimals, and pasted grouped numbers", () => {
    expect(parseDecimalInput("1.1000")).toBe(1.1);
    expect(parseDecimalInput(" 1,0950 ")).toBe(1.095);
    expect(parseDecimalInput("0,25")).toBe(0.25);
    expect(parseDecimalInput("100,000.50")).toBe(100000.5);
    expect(parseDecimalInput("1.250,75")).toBe(1250.75);
    expect(parseDecimalInput("1,000,000")).toBe(1000000);
  });

  it("returns null for empty, incomplete, or non-numeric strings", () => {
    expect(parseDecimalInput("")).toBeNull();
    expect(parseDecimalInput("   ")).toBeNull();
    expect(parseDecimalInput(".")).toBeNull();
    expect(parseDecimalInput(",")).toBeNull();
    expect(parseDecimalInput("abc")).toBeNull();
    expect(parseDecimalInput("1.2.3")).toBeNull();
  });

  it("formats lot sizes cleanly according to volumeStep precision", () => {
    expect(countStepDecimals(0.01)).toBe(2);
    expect(countStepDecimals(1)).toBe(0);
    expect(countStepDecimals(0.001)).toBe(3);

    expect(formatLotSize(0.02, 0.01)).toBe("0.02");
    expect(formatLotSize(0.1, 0.01)).toBe("0.10");
    expect(formatLotSize(20, 1)).toBe("20");
    expect(formatMoney(1000, "USD")).toBe("1,000.00 USD");
  });
});
