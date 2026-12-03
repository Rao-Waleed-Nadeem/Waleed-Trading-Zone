import type { AssetClass, Instrument } from "@/modules/risk-calculator/engine";

export type InstrumentSource = "seed" | "yahoo" | "binance" | "twelvedata" | "manual";

export interface CatalogInstrument extends Instrument {
  id?: string;
  source: InstrumentSource;
  updatedAt?: string;
}

export interface InstrumentCatalogResponse {
  version: number;
  etag: string;
  count: number;
  instruments: CatalogInstrument[];
}

export interface InstrumentSearchQuery {
  query?: string;
  assetClass?: AssetClass;
  limit?: number;
}
