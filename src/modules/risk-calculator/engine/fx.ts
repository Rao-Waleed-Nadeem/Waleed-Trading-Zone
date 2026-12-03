import type { FxLookup } from "./types";

const USD_PARITY_QUOTES = new Set(["USDT"]);

export function normalizeCurrency(currency: string): string {
  if (currency.length === 3) {
    const c0 = currency.charCodeAt(0);
    const c1 = currency.charCodeAt(1);
    const c2 = currency.charCodeAt(2);
    if (c0 >= 65 && c0 <= 90 && c1 >= 65 && c1 <= 90 && c2 >= 65 && c2 <= 90) {
      return currency;
    }
  }
  return currency.trim().toUpperCase();
}

export function isUsdParityCurrency(currency: string): boolean {
  return USD_PARITY_QUOTES.has(normalizeCurrency(currency));
}

export function resolveFxCurrency(currency: string): string {
  if (currency === "USD" || currency === "USDT") {
    return "USD";
  }
  const normalized = normalizeCurrency(currency);
  return USD_PARITY_QUOTES.has(normalized) ? "USD" : normalized;
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function lookupOverride(
  overrides: Readonly<Record<string, number>>,
  from: string,
  to: string
): number | null {
  const direct = overrides[`${from}/${to}`];
  if (isPositiveFinite(direct)) {
    return direct;
  }

  const inverse = overrides[`${to}/${from}`];
  if (isPositiveFinite(inverse)) {
    return 1 / inverse;
  }

  return null;
}

/**
 * Builds a synchronous FX multiplier lookup `fx(from, to)` from a USD-based
 * rate table (e.g. Frankfurter `/latest?base=USD`), plus optional manual pair
 * overrides (`"JPY/USD": 0.006667` or `"USD/JPY": 150`).
 */
export function createFxLookup(
  usdRates: Readonly<Record<string, number>>,
  manualOverrides?: Readonly<Record<string, number>>
): FxLookup {
  return (from: string, to: string): number | null => {
    if (!from || !to) {
      return null;
    }
    if (from === to) {
      return from.trim() === "" ? null : 1;
    }

    const rawFrom = normalizeCurrency(from);
    const rawTo = normalizeCurrency(to);
    if (!rawFrom || !rawTo) {
      return null;
    }

    const fromCcy = USD_PARITY_QUOTES.has(rawFrom) ? "USD" : rawFrom;
    const toCcy = USD_PARITY_QUOTES.has(rawTo) ? "USD" : rawTo;

    if (fromCcy === toCcy) {
      return 1;
    }

    if (manualOverrides) {
      const exactOverride =
        lookupOverride(manualOverrides, rawFrom, rawTo) ??
        lookupOverride(manualOverrides, fromCcy, toCcy);
      if (exactOverride !== null) {
        return exactOverride;
      }
    }

    const rateUsdToFrom = fromCcy === "USD" ? 1 : usdRates[fromCcy];
    const rateUsdToTo = toCcy === "USD" ? 1 : usdRates[toCcy];

    if (!isPositiveFinite(rateUsdToFrom) || !isPositiveFinite(rateUsdToTo)) {
      return null;
    }

    return rateUsdToTo / rateUsdToFrom;
  };
}
