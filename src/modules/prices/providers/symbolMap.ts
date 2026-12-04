import { BUNDLED_SEED_INSTRUMENTS } from "@/modules/instruments/seed";
import type { CatalogInstrument } from "@/modules/instruments/types";

export interface ProviderSymbolTarget {
  symbol: string;
  yahooSymbol?: string;
  binanceSymbol?: string;
  twelveDataSymbol?: string;
  isCrypto: boolean;
}

const KNOWN_FIAT_CODES = new Set([
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "AUD",
  "NZD",
  "CAD",
  "CHF",
  "SGD",
  "HKD",
  "NOK",
  "SEK",
  "DKK",
  "PLN",
  "CZK",
  "HUF",
  "TRY",
  "MXN",
  "ZAR",
  "CNH",
  "CNY",
  "INR",
]);

const seedBySymbol = new Map<string, CatalogInstrument>(
  BUNDLED_SEED_INSTRUMENTS.map((item) => [item.symbol.toUpperCase(), item])
);

function buildTwelveDataFallback(symbol: string, catalogItem?: CatalogInstrument): string {
  if (catalogItem) {
    if (catalogItem.assetClass === "forex" || catalogItem.assetClass === "metal") {
      if (catalogItem.baseCcy && catalogItem.quoteCcy) {
        return `${catalogItem.baseCcy}/${catalogItem.quoteCcy}`;
      }
      if (/^[A-Z]{6}$/.test(symbol)) {
        return `${symbol.slice(0, 3)}/${symbol.slice(3)}`;
      }
    }
    if (catalogItem.assetClass === "crypto" && catalogItem.baseCcy) {
      return `${catalogItem.baseCcy}/${catalogItem.quoteCcy}`;
    }
    return symbol;
  }

  if (/^[A-Z]{6}$/.test(symbol)) {
    const base = symbol.slice(0, 3);
    const quote = symbol.slice(3);
    if (KNOWN_FIAT_CODES.has(base) && KNOWN_FIAT_CODES.has(quote)) {
      return `${base}/${quote}`;
    }
  }

  return symbol;
}

export function resolveProviderSymbolTarget(
  rawSymbol: string,
  catalogOverride?: CatalogInstrument
): ProviderSymbolTarget {
  const symbol = rawSymbol.trim().toUpperCase().replace(/\//g, "");
  const catalogItem = catalogOverride ?? seedBySymbol.get(symbol);

  if (catalogItem) {
    return {
      symbol,
      yahooSymbol: catalogItem.yahooSymbol,
      binanceSymbol: catalogItem.binanceSymbol,
      twelveDataSymbol: buildTwelveDataFallback(symbol, catalogItem),
      isCrypto: catalogItem.assetClass === "crypto",
    };
  }

  // Fallback heuristics for symbols outside bundled seed (e.g. T10 dynamic symbols)
  if (/^[A-Z]{6}$/.test(symbol)) {
    const base = symbol.slice(0, 3);
    const quote = symbol.slice(3);
    if (KNOWN_FIAT_CODES.has(base) && KNOWN_FIAT_CODES.has(quote)) {
      return {
        symbol,
        yahooSymbol: `${symbol}=X`,
        twelveDataSymbol: `${base}/${quote}`,
        isCrypto: false,
      };
    }
    if (quote === "USD") {
      return {
        symbol,
        yahooSymbol: `${base}-USD`,
        binanceSymbol: `${base}USDT`,
        twelveDataSymbol: `${base}/USD`,
        isCrypto: true,
      };
    }
  }

  if (symbol.endsWith("USDT") && symbol.length > 4) {
    const base = symbol.slice(0, -4);
    return {
      symbol,
      yahooSymbol: `${base}-USD`,
      binanceSymbol: symbol,
      twelveDataSymbol: `${base}/USD`,
      isCrypto: true,
    };
  }

  return {
    symbol,
    yahooSymbol: symbol,
    twelveDataSymbol: symbol,
    isCrypto: false,
  };
}
