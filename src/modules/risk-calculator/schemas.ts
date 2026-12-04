import { z } from "zod";

export const riskAssetClassSchema = z.enum([
  "forex",
  "metal",
  "index",
  "energy",
  "crypto",
  "stock",
  "etf",
  "commodity",
]);

export const riskInstrumentInlineSchema = z.object({
  symbol: z.string().trim().toUpperCase().min(1).max(24),
  name: z.string().trim().min(1).max(120).optional(),
  assetClass: riskAssetClassSchema,
  baseCcy: z.string().trim().toUpperCase().min(2).max(12).optional(),
  quoteCcy: z.string().trim().toUpperCase().min(2).max(12),
  contractSize: z.number().finite().positive(),
  pipSize: z.number().finite().positive(),
  digits: z.number().int().min(0).max(8).default(5),
  volumeMin: z.number().finite().positive(),
  volumeStep: z.number().finite().positive(),
  volumeMax: z.number().finite().positive(),
  leverageCap: z.number().int().min(1).max(5000).optional(),
  verified: z.boolean().default(false),
});

export const riskInstrumentRefSchema = z.object({
  symbol: z.string().trim().toUpperCase().min(1).max(24),
});

export const calculateRiskBodySchema = z.object({
  accountCcy: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "accountCcy must be a 3-letter ISO currency code"),
  balance: z.number().finite().positive("balance must be positive"),
  leverage: z.number().int().min(1).max(5000),
  riskMode: z.enum(["percent", "amount"]),
  riskValue: z.number().finite().positive("riskValue must be positive"),
  entry: z.number().finite().positive("entry must be positive"),
  sl: z.number().finite().positive("sl must be positive"),
  tp: z.number().finite().positive("tp must be positive"),
  instrument: z.union([riskInstrumentInlineSchema, riskInstrumentRefSchema]),
  fxRates: z.record(z.string().trim().toUpperCase(), z.number().finite().positive()).optional(),
  fxAgeMs: z.number().finite().nonnegative().optional(),
  highRiskPercentThreshold: z.number().finite().positive().max(100).optional(),
});

export const riskWarningSchema = z.object({
  code: z.enum([
    "BELOW_MIN_LOT",
    "RISK_EXCEEDS_BALANCE",
    "CLAMPED_MAX_LOT",
    "MARGIN_EXCEEDS_BALANCE",
    "LOW_FREE_MARGIN",
    "HIGH_RISK",
    "RR_BELOW_1",
    "STALE_FX",
  ]),
  message: z.string(),
  meta: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
});

export const calculateRiskResponseSchema = z.object({
  direction: z.enum(["LONG", "SHORT"]),
  lots: z.number(),
  rawLots: z.number(),
  requestedRiskAmount: z.number(),
  requestedRiskPercent: z.number(),
  actualRisk: z.number(),
  actualRiskPercent: z.number(),
  potentialProfit: z.number(),
  rr: z.number(),
  slDistance: z.number(),
  tpDistance: z.number(),
  slPips: z.number(),
  tpPips: z.number(),
  pipUnitLabel: z.enum(["pips", "points"]),
  lossPerLot: z.number(),
  profitPerLot: z.number(),
  pipValuePerLot: z.number(),
  margin: z.number(),
  effectiveLeverage: z.number(),
  breakevenWinRate: z.number(),
  fxRateUsed: z.number(),
  minLotRisk: z.number().optional(),
  minLotRiskPercent: z.number().optional(),
  warnings: z.array(riskWarningSchema),
});

export type CalculateRiskBody = z.infer<typeof calculateRiskBodySchema>;
export type CalculateRiskResponse = z.infer<typeof calculateRiskResponseSchema>;
