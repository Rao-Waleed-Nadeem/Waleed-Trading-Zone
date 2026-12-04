import { resolveRequestAuth } from "@/core/auth/resolver";
import { okResult, withHandler } from "@/core/http/withHandler";
import { createTradeBodySchema, listTradesQuerySchema } from "@/modules/journal/schemas";
import {
  createPlannedTradeForUser,
  listTradesForUser,
} from "@/modules/journal/server/journalService";

export const dynamic = "force-dynamic";

export const GET = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    querySchema: listTradesQuerySchema,
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "trades:list" },
  },
  async ({ auth, query }) => {
    return listTradesForUser(auth!.userId, query);
  }
);

export const POST = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    bodySchema: createTradeBodySchema,
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "trades:create" },
  },
  async ({ auth, body }) => {
    const result = await createPlannedTradeForUser(auth!.userId, body);
    return okResult(result, { status: 201 });
  }
);
