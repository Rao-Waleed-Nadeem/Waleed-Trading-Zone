import { resolveRequestAuth } from "@/core/auth/resolver";
import { withHandler } from "@/core/http/withHandler";
import { accountIdParamSchema, updateAccountBodySchema } from "@/modules/accounts/schemas";
import {
  archiveAccountForUser,
  updateAccountForUser,
} from "@/modules/accounts/server/accountService";

export const dynamic = "force-dynamic";

export const PATCH = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    paramsSchema: accountIdParamSchema,
    bodySchema: updateAccountBodySchema,
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "accounts:update" },
  },
  async ({ auth, params, body }) => {
    return updateAccountForUser(auth!.userId, params.id, body);
  }
);

export const DELETE = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    paramsSchema: accountIdParamSchema,
    rateLimit: { limit: 30, windowMs: 60_000, keyPrefix: "accounts:archive" },
  },
  async ({ auth, params }) => {
    return archiveAccountForUser(auth!.userId, params.id);
  }
);
