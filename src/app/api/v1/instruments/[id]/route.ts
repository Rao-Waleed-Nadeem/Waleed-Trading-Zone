import { resolveRequestAuth } from "@/core/auth/resolver";
import { withHandler } from "@/core/http/withHandler";
import { instrumentIdParamSchema, updateInstrumentBodySchema } from "@/modules/instruments/schemas";
import {
  softDeleteUserInstrument,
  updateUserInstrument,
} from "@/modules/instruments/server/catalogService";

export const dynamic = "force-dynamic";

export const PATCH = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    paramsSchema: instrumentIdParamSchema,
    bodySchema: updateInstrumentBodySchema,
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "instruments:update" },
  },
  async ({ auth, params, body }) => {
    const instrument = await updateUserInstrument(auth!.userId, params.id, body);
    return { instrument };
  }
);

export const DELETE = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    paramsSchema: instrumentIdParamSchema,
    rateLimit: { limit: 30, windowMs: 60_000, keyPrefix: "instruments:delete" },
  },
  async ({ auth, params }) => {
    return softDeleteUserInstrument(auth!.userId, params.id);
  }
);
