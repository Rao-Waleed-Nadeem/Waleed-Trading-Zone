import type { AssetClass } from "@/modules/risk-calculator/engine";
import type { ProposedInstrumentSpec } from "../schemas";

export interface LookupCandidateRaw {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  baseCcy?: string;
  quoteCcy: string;
  exchange?: string;
  yahooSymbol?: string;
  binanceSymbol?: string;
  source: "yahoo" | "binance" | "twelvedata";
  confidence: number;
}

export function defaultsFor(
  assetClass: AssetClass,
  symbol: string,
  quoteCcy: string
): ProposedInstrumentSpec {
  const upperSym = symbol.trim().toUpperCase();
  const upperQuote = quoteCcy.trim().toUpperCase() || "USD";

  switch (assetClass) {
    case "forex": {
      const isHundredUnitPip = upperQuote === "JPY" || upperQuote === "HUF";
      return {
        contractSize: 100_000,
        pipSize: isHundredUnitPip ? 0.01 : 0.0001,
        digits: isHundredUnitPip ? 3 : 5,
        volumeMin: 0.01,
        volumeStep: 0.01,
        volumeMax: 100,
      };
    }

    case "metal": {
      const isSilver = upperSym.startsWith("XAG") || upperSym.includes("SILVER");
      return {
        contractSize: isSilver ? 5_000 : 100,
        pipSize: 0.01,
        digits: isSilver ? 3 : 2,
        volumeMin: 0.01,
        volumeStep: 0.01,
        volumeMax: 100,
      };
    }

    case "index":
      return {
        contractSize: 1,
        pipSize: 1.0,
        digits: 1,
        volumeMin: 0.1,
        volumeStep: 0.1,
        volumeMax: 100,
      };

    case "energy":
    case "commodity":
      return {
        contractSize: 1_000,
        pipSize: 0.01,
        digits: 3,
        volumeMin: 0.01,
        volumeStep: 0.01,
        volumeMax: 100,
      };

    case "crypto": {
      const isBtc = upperSym.startsWith("BTC");
      return {
        contractSize: 1,
        pipSize: isBtc ? 1.0 : 0.01,
        digits: 2,
        volumeMin: 0.01,
        volumeStep: 0.01,
        volumeMax: 100,
      };
    }

    case "stock":
    case "etf":
      return {
        contractSize: 1,
        pipSize: 0.01,
        digits: 2,
        volumeMin: 1,
        volumeStep: 1,
        volumeMax: 10_000,
      };
  }
}
