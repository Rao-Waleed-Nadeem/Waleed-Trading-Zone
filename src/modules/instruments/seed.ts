import rawSeedData from "../../../data/instruments.seed.json";
import type { AssetClass } from "@/modules/risk-calculator/engine";
import type { CatalogInstrument, InstrumentSource } from "./types";

interface RawSeedRow {
  symbol: string;
  name: string;
  assetClass: string;
  baseCcy?: string | null;
  quoteCcy: string;
  contractSize: number;
  pipSize: number;
  digits: number;
  volumeMin: number;
  volumeStep: number;
  volumeMax: number;
  leverageCap?: number | null;
  yahooSymbol?: string | null;
  binanceSymbol?: string | null;
  source?: string;
  verified?: boolean;
}

export const SEED_CATALOG_VERSION: number = rawSeedData.version;

export const BUNDLED_SEED_INSTRUMENTS: readonly CatalogInstrument[] = (
  rawSeedData.instruments as RawSeedRow[]
).map((row) => ({
  id: `seed:${row.symbol.toUpperCase()}`,
  symbol: row.symbol.toUpperCase(),
  name: row.name,
  assetClass: row.assetClass as AssetClass,
  ...(row.baseCcy ? { baseCcy: row.baseCcy.toUpperCase() } : {}),
  quoteCcy: row.quoteCcy.toUpperCase(),
  contractSize: row.contractSize,
  pipSize: row.pipSize,
  digits: row.digits,
  volumeMin: row.volumeMin,
  volumeStep: row.volumeStep,
  volumeMax: row.volumeMax,
  ...(typeof row.leverageCap === "number" ? { leverageCap: row.leverageCap } : {}),
  ...(row.yahooSymbol ? { yahooSymbol: row.yahooSymbol } : {}),
  ...(row.binanceSymbol ? { binanceSymbol: row.binanceSymbol } : {}),
  source: (row.source ?? "seed") as InstrumentSource,
  verified: Boolean(row.verified),
}));
