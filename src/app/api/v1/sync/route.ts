import { resolveRequestAuth } from "@/core/auth/resolver";
import { withHandler } from "@/core/http/withHandler";
import { syncBodySchema } from "@/modules/accounts/schemas";
import { syncUserData } from "@/modules/accounts/server/accountService";

export const dynamic = "force-dynamic";

export const POST = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    bodySchema: syncBodySchema,
    rateLimit: { limit: 30, windowMs: 60_000, keyPrefix: "sync:accounts" },
  },
  async ({ auth, body }) => {
    return syncUserData(auth!.userId, body);
  }
);
