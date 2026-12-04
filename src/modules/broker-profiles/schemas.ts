import { z } from "zod";

export const brokerProfileIdSchema = z.string().uuid("Broker profile id must be a valid UUID");

export const brokerProfileSchema = z.object({
  id: brokerProfileIdSchema,
  name: z.string().trim().min(1, "Broker profile name is required").max(60),
  notes: z.string().trim().max(240).nullable().optional(),
  isDefault: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const createBrokerProfileBodySchema = z.object({
  id: brokerProfileIdSchema.optional(),
  name: z.string().trim().min(1, "Broker profile name is required").max(60),
  notes: z.string().trim().max(240).nullable().optional(),
  isDefault: z.boolean().optional(),
});

export const updateBrokerProfileBodySchema = z.object({
  id: brokerProfileIdSchema.optional(),
  name: z.string().trim().min(1, "Broker profile name is required").max(60).optional(),
  notes: z.string().trim().max(240).nullable().optional(),
  isDefault: z.boolean().optional(),
});

export const updateBrokerProfileQuerySchema = z.object({
  id: brokerProfileIdSchema.optional(),
});

export const instrumentOverrideTargetParamSchema = z.object({
  id: z.string().trim().min(1, "Instrument identifier is required").max(64),
});

export const instrumentOverrideQuerySchema = z.object({
  profile: brokerProfileIdSchema,
});

export const instrumentOverrideSchema = z.object({
  id: z.string().uuid(),
  brokerProfileId: brokerProfileIdSchema,
  instrumentId: z.string().min(1),
  symbol: z.string().trim().toUpperCase().min(1).max(24),
  contractSize: z.number().finite().positive().nullable().optional(),
  pipSize: z.number().finite().positive().nullable().optional(),
  digits: z.number().int().min(0).max(8).nullable().optional(),
  volumeMin: z.number().finite().positive().nullable().optional(),
  volumeStep: z.number().finite().positive().nullable().optional(),
  volumeMax: z.number().finite().positive().nullable().optional(),
  leverageCap: z.number().int().min(1).max(5000).nullable().optional(),
  symbolAlias: z.string().trim().max(32).nullable().optional(),
  verified: z.boolean(),
  verifiedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const upsertInstrumentOverrideBodySchema = z
  .object({
    id: z.string().uuid().optional(),
    symbol: z.string().trim().toUpperCase().min(1).max(24).optional(),
    contractSize: z.number().finite().positive().nullable().optional(),
    pipSize: z.number().finite().positive().nullable().optional(),
    digits: z.number().int().min(0).max(8).nullable().optional(),
    volumeMin: z.number().finite().positive().nullable().optional(),
    volumeStep: z.number().finite().positive().nullable().optional(),
    volumeMax: z.number().finite().positive().nullable().optional(),
    leverageCap: z.number().int().min(1).max(5000).nullable().optional(),
    symbolAlias: z.string().trim().max(32).nullable().optional(),
    verified: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.volumeMin !== null &&
      data.volumeMin !== undefined &&
      data.volumeMax !== null &&
      data.volumeMax !== undefined &&
      data.volumeMax < data.volumeMin
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["volumeMax"],
        message: "volumeMax must be >= volumeMin",
      });
    }
  });

export const brokerProfilesListResponseSchema = z.object({
  profiles: z.array(brokerProfileSchema),
  overrides: z.array(instrumentOverrideSchema),
});

export const brokerProfileSingleResponseSchema = z.object({
  profile: brokerProfileSchema,
});

export const instrumentOverrideResponseSchema = z.object({
  override: instrumentOverrideSchema,
});

export type CreateBrokerProfileBody = z.infer<typeof createBrokerProfileBodySchema>;
export type UpdateBrokerProfileBody = z.infer<typeof updateBrokerProfileBodySchema>;
export type UpsertInstrumentOverrideBody = z.infer<typeof upsertInstrumentOverrideBodySchema>;
