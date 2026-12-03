import { z } from "zod";

export const assetClassSchema = z.enum([
  "forex",
  "metal",
  "index",
  "energy",
  "crypto",
  "stock",
  "etf",
  "commodity",
]);

export const instrumentSourceSchema = z.enum(["seed", "yahoo", "binance", "twelvedata", "manual"]);

export const catalogInstrumentSchema = z.object({
  id: z.string().optional(),
  symbol: z.string().min(1),
  name: z.string().min(1),
  assetClass: assetClassSchema,
  baseCcy: z.string().optional(),
  quoteCcy: z.string().min(1),
  contractSize: z.number().positive(),
  pipSize: z.number().positive(),
  digits: z.number().int().min(0),
  volumeMin: z.number().positive(),
  volumeStep: z.number().positive(),
  volumeMax: z.number().positive(),
  leverageCap: z.number().int().positive().optional(),
  yahooSymbol: z.string().optional(),
  binanceSymbol: z.string().optional(),
  source: instrumentSourceSchema,
  verified: z.boolean(),
  updatedAt: z.string().optional(),
});

export const instrumentsQuerySchema = z.object({
  query: z.string().trim().max(64).optional(),
  class: assetClassSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const instrumentsListResponseSchema = z.object({
  instruments: z.array(catalogInstrumentSchema),
  count: z.number().int().nonnegative(),
});

export const instrumentCatalogResponseSchema = z.object({
  version: z.number().int().positive(),
  etag: z.string().min(1),
  count: z.number().int().nonnegative(),
  instruments: z.array(catalogInstrumentSchema),
});
