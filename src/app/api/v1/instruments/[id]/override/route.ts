import { resolveRequestAuth } from "@/core/auth/resolver";
import { withHandler } from "@/core/http/withHandler";
import {
  instrumentOverrideQuerySchema,
  instrumentOverrideTargetParamSchema,
  upsertInstrumentOverrideBodySchema,
} from "@/modules/broker-profiles/schemas";
import {
  deleteInstrumentOverrideForUser,
  upsertInstrumentOverrideForUser,
} from "@/modules/broker-profiles/server/brokerProfileService";

export const dynamic = "force-dynamic";

export const PUT = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    paramsSchema: instrumentOverrideTargetParamSchema,
    querySchema: instrumentOverrideQuerySchema,
    bodySchema: upsertInstrumentOverrideBodySchema,
    rateLimit: { limit: 120, windowMs: 60_000, keyPrefix: "broker-profiles:override-put" },
  },
  async ({ auth, params, query, body }) => {
    return upsertInstrumentOverrideForUser(auth!.userId, params.id, query.profile, body);
  }
);

export const DELETE = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    paramsSchema: instrumentOverrideTargetParamSchema,
    querySchema: instrumentOverrideQuerySchema,
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "broker-profiles:override-del" },
  },
  async ({ auth, params, query }) => {
    return deleteInstrumentOverrideForUser(auth!.userId, params.id, query.profile);
  }
);
