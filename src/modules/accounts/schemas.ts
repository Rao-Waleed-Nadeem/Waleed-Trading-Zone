import { z } from "zod";

export const currencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code (e.g. USD, EUR, GBP, JPY, PKR)");

export const accountRiskModeSchema = z.enum(["percent", "amount"]);

export const balanceEventReasonSchema = z.enum(["deposit", "withdrawal", "trade", "adjustment"]);

export const accountIdParamSchema = z.object({
  id: z.string().uuid("Account id must be a valid UUID"),
});

export const tradingAccountSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, "Account name is required").max(60),
  currency: currencyCodeSchema,
  balance: z.number().finite().positive("Balance must be greater than 0"),
  leverage: z.number().int().min(1, "Leverage must be at least 1").max(5000),
  defaultRiskMode: accountRiskModeSchema,
  defaultRiskValue: z.number().finite().positive("Default risk must be greater than 0"),
  brokerProfileId: z.string().uuid().nullable().optional(),
  isDefault: z.boolean(),
  archivedAt: z.string().nullable().optional(),
  clientUpdatedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const balanceEventSchema = z.object({
  id: z.string().uuid(),
  tradingAccountId: z.string().uuid(),
  delta: z.number().finite(),
  balanceAfter: z.number().finite().nonnegative(),
  reason: balanceEventReasonSchema,
  tradeId: z.string().uuid().nullable().optional(),
  note: z.string().max(240).nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

function validateRiskModeBounds(
  mode: "percent" | "amount" | undefined,
  value: number | undefined,
  ctx: z.RefinementCtx
): void {
  if (mode === "percent" && value !== undefined && value > 100) {
    ctx.addIssue({
      code: "custom",
      path: ["defaultRiskValue"],
      message: "Percentage risk cannot exceed 100%",
    });
  }
}

export const createAccountBodySchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1, "Account name is required").max(60),
    currency: currencyCodeSchema,
    balance: z.number().finite().positive("Starting balance must be greater than 0"),
    leverage: z.number().int().min(1, "Leverage must be at least 1").max(5000),
    defaultRiskMode: accountRiskModeSchema.default("percent"),
    defaultRiskValue: z.number().finite().positive("Default risk must be greater than 0"),
    isDefault: z.boolean().optional(),
    note: z.string().trim().max(240).optional(),
  })
  .superRefine((data, ctx) => {
    validateRiskModeBounds(data.defaultRiskMode, data.defaultRiskValue, ctx);
  });

export const updateAccountBodySchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    currency: currencyCodeSchema.optional(),
    balance: z.number().finite().positive("Balance must be greater than 0").optional(),
    leverage: z.number().int().min(1).max(5000).optional(),
    defaultRiskMode: accountRiskModeSchema.optional(),
    defaultRiskValue: z.number().finite().positive().optional(),
    isDefault: z.boolean().optional(),
    balanceEventReason: balanceEventReasonSchema.optional(),
    balanceNote: z.string().trim().max(240).optional(),
    clientUpdatedAt: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    validateRiskModeBounds(data.defaultRiskMode, data.defaultRiskValue, ctx);
  });

export const accountsListResponseSchema = z.object({
  accounts: z.array(tradingAccountSchema),
  balanceEvents: z.array(balanceEventSchema),
});

export const accountDetailResponseSchema = z.object({
  account: tradingAccountSchema,
  balanceEvent: balanceEventSchema.nullable().optional(),
});

export const syncBodySchema = z.object({
  accounts: z.array(tradingAccountSchema).max(50).default([]),
  balanceEvents: z.array(balanceEventSchema).max(250).default([]),
  lastSyncAt: z.string().nullable().optional(),
});

export const syncResponseSchema = z.object({
  accounts: z.array(tradingAccountSchema),
  balanceEvents: z.array(balanceEventSchema),
  syncedAt: z.string(),
});

export const meResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    name: z.string().nullable(),
    email: z.string().nullable(),
    image: z.string().nullable(),
  }),
  providers: z.object({
    github: z.boolean(),
    google: z.boolean(),
  }),
});

export type CreateAccountBody = z.infer<typeof createAccountBodySchema>;
export type UpdateAccountBody = z.infer<typeof updateAccountBodySchema>;
export type SyncBody = z.infer<typeof syncBodySchema>;
