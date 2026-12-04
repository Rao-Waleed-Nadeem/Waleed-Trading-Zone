import { resolveRequestAuth } from "@/core/auth/resolver";
import { withHandler } from "@/core/http/withHandler";
import { tradeIdParamSchema, updateTradeBodySchema } from "@/modules/journal/schemas";
import { updateTradeForUser } from "@/modules/journal/server/journalService";

export const dynamic = "force-dynamic";

export const PATCH = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    paramsSchema: tradeIdParamSchema,
    bodySchema: updateTradeBodySchema,
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "trades:update" },
  },
  async ({ auth, params, body }) => {
    return updateTradeForUser(auth!.userId, params.id, body);
  }
);
