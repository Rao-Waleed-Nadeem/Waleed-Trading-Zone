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
  scope: z.enum(["all", "mine"]).default("all").optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const instrumentIdParamSchema = z.object({
  id: z.string().uuid("Instrument id must be a valid UUID"),
});

export const proposedInstrumentSpecSchema = z.object({
  contractSize: z.number().finite().positive(),
  pipSize: z.number().finite().positive(),
  digits: z.number().int().min(0).max(8),
  volumeMin: z.number().finite().positive(),
  volumeStep: z.number().finite().positive(),
  volumeMax: z.number().finite().positive(),
  leverageCap: z.number().int().positive().max(5000).optional(),
});

export const instrumentLookupBodySchema = z.object({
  query: z.string().trim().min(1, "Enter a symbol or instrument name").max(40),
});

export const lookupCandidateSchema = z.object({
  symbol: z.string().trim().min(1).max(24),
  name: z.string().trim().min(1).max(120),
  assetClass: assetClassSchema,
  baseCcy: z.string().trim().max(12).optional(),
  quoteCcy: z.string().trim().min(1).max(12),
  exchange: z.string().trim().max(40).optional(),
  yahooSymbol: z.string().trim().max(40).optional(),
  binanceSymbol: z.string().trim().max(40).optional(),
  source: instrumentSourceSchema,
  proposedSpec: proposedInstrumentSpecSchema,
  confidence: z.number().min(0).max(1),
  needsVerification: z.boolean(),
});

export const instrumentLookupResponseSchema = z.object({
  query: z.string(),
  candidates: z.array(lookupCandidateSchema),
  warnings: z.array(z.string()).optional(),
});

export const createInstrumentBodySchema = z
  .object({
    symbol: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9._-]{1,24}$/, "Symbol must be 1-24 uppercase ticker characters"),
    name: z.string().trim().min(1, "Instrument name is required").max(120),
    assetClass: assetClassSchema,
    baseCcy: z.string().trim().toUpperCase().max(12).optional(),
    quoteCcy: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,12}$/, "Quote currency must be 2-12 uppercase characters"),
    contractSize: z.number().finite().positive(),
    pipSize: z.number().finite().positive(),
    digits: z.number().int().min(0).max(8),
    volumeMin: z.number().finite().positive(),
    volumeStep: z.number().finite().positive(),
    volumeMax: z.number().finite().positive(),
    leverageCap: z.number().int().positive().max(5000).nullable().optional(),
    yahooSymbol: z.string().trim().max(40).nullable().optional(),
    binanceSymbol: z.string().trim().max(40).nullable().optional(),
    source: instrumentSourceSchema.default("manual"),
    verified: z.boolean().default(false),
  })
  .refine((data) => data.volumeMax >= data.volumeMin, {
    path: ["volumeMax"],
    message: "Max volume must be >= min volume",
  });

export const updateInstrumentBodySchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  assetClass: assetClassSchema.optional(),
  baseCcy: z.string().trim().toUpperCase().max(12).nullable().optional(),
  quoteCcy: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,12}$/)
    .optional(),
  contractSize: z.number().finite().positive().optional(),
  pipSize: z.number().finite().positive().optional(),
  digits: z.number().int().min(0).max(8).optional(),
  volumeMin: z.number().finite().positive().optional(),
  volumeStep: z.number().finite().positive().optional(),
  volumeMax: z.number().finite().positive().optional(),
  leverageCap: z.number().int().positive().max(5000).nullable().optional(),
  yahooSymbol: z.string().trim().max(40).nullable().optional(),
  binanceSymbol: z.string().trim().max(40).nullable().optional(),
  verified: z.boolean().optional(),
});

export const instrumentSingleResponseSchema = z.object({
  instrument: catalogInstrumentSchema,
});

export type ProposedInstrumentSpec = z.infer<typeof proposedInstrumentSpecSchema>;
export type LookupCandidate = z.infer<typeof lookupCandidateSchema>;
export type InstrumentLookupResponse = z.infer<typeof instrumentLookupResponseSchema>;
export type CreateInstrumentBody = z.infer<typeof createInstrumentBodySchema>;
export type UpdateInstrumentBody = z.infer<typeof updateInstrumentBodySchema>;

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
