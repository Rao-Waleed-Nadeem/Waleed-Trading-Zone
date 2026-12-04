import { z } from "zod";
import { balanceEventSchema, tradingAccountSchema } from "@/modules/accounts/schemas";
import { calculateRiskResponseSchema } from "@/modules/risk-calculator/schemas";

export const tradeDirectionSchema = z.enum(["LONG", "SHORT"]);
export const tradeStatusSchema = z.enum(["planned", "open", "closed", "cancelled"]);

export const tradeIdParamSchema = z.object({
  id: z.string().uuid("Trade id must be a valid UUID"),
});

export const tradeCalcSnapshotSchema = z.object({
  symbol: z.string().trim().toUpperCase().min(1).max(24),
  instrumentName: z.string().trim().min(1).max(120),
  accountName: z.string().trim().min(1).max(80),
  accountCcy: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  balanceAtPlan: z.number().finite().positive(),
  leverage: z.number().int().min(1).max(5000),
  riskMode: z.enum(["percent", "amount"]),
  riskValue: z.number().finite().positive(),
  contractSize: z.number().finite().positive(),
  pipSize: z.number().finite().positive(),
  digits: z.number().int().min(0).max(8),
  quoteCcy: z.string().trim().toUpperCase().min(2).max(12),
  fxRateUsed: z.number().finite().positive(),
  brokerProfileId: z.string().nullable().optional(),
  brokerProfileName: z.string().nullable().optional(),
  output: calculateRiskResponseSchema,
});

export const tradeRecordSchema = z.object({
  id: z.string().uuid(),
  tradingAccountId: z.string().min(1),
  instrumentId: z.string().min(1),
  symbol: z.string().trim().toUpperCase().min(1).max(24),
  accountCcy: z.string().trim().toUpperCase().length(3),
  accountName: z.string().trim().min(1).max(80),
  direction: tradeDirectionSchema,
  status: tradeStatusSchema,
  entry: z.number().finite().positive(),
  sl: z.number().finite().positive(),
  tp: z.number().finite().positive(),
  lots: z.number().finite().positive(),
  riskAmount: z.number().finite().nonnegative(),
  riskPercent: z.number().finite().nonnegative(),
  rr: z.number().finite().nonnegative(),
  plannedAt: z.string(),
  openedAt: z.string().nullable().optional(),
  closedAt: z.string().nullable().optional(),
  exitPrice: z.number().finite().positive().nullable().optional(),
  pnl: z.number().finite().nullable().optional(),
  fees: z.number().finite().nonnegative(),
  setup: z.string().max(120).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  screenshots: z.array(z.string()).default([]),
  calcSnapshot: tradeCalcSnapshotSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const listTradesQuerySchema = z.object({
  status: tradeStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const createTradeBodySchema = z.object({
  id: z.string().uuid().optional(),
  tradingAccountId: z.string().uuid().nullable().optional(),
  instrumentId: z.string().trim().min(1).max(64).optional(),
  symbol: z.string().trim().toUpperCase().min(1).max(24),
  direction: tradeDirectionSchema,
  entry: z.number().finite().positive(),
  sl: z.number().finite().positive(),
  tp: z.number().finite().positive(),
  lots: z.number().finite().positive(),
  riskAmount: z.number().finite().nonnegative(),
  riskPercent: z.number().finite().nonnegative(),
  rr: z.number().finite().nonnegative(),
  setup: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
  calcSnapshot: tradeCalcSnapshotSchema,
});

export const updateTradeBodySchema = z
  .object({
    status: tradeStatusSchema.optional(),
    exitPrice: z.number().finite().positive().optional(),
    fees: z.number().finite().nonnegative().optional(),
    balanceEventId: z.string().uuid().optional(),
    setup: z.string().trim().max(120).nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === "closed" && data.exitPrice === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["exitPrice"],
        message: "exitPrice is required when closing a trade",
      });
    }
  });

export const tradesListResponseSchema = z.object({
  trades: z.array(tradeRecordSchema),
});

export const tradeSingleResponseSchema = z.object({
  trade: tradeRecordSchema,
});

export const tradeUpdateResponseSchema = z.object({
  trade: tradeRecordSchema,
  account: tradingAccountSchema.nullable().optional(),
  balanceEvent: balanceEventSchema.nullable().optional(),
});

export type CreateTradeBody = z.infer<typeof createTradeBodySchema>;
export type UpdateTradeBody = z.infer<typeof updateTradeBodySchema>;
