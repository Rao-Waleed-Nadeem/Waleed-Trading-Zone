import { resolveRequestAuth } from "@/core/auth/resolver";
import { okResult, withHandler } from "@/core/http/withHandler";
import { createAccountBodySchema } from "@/modules/accounts/schemas";
import {
  createAccountForUser,
  listAccountsForUser,
} from "@/modules/accounts/server/accountService";

export const dynamic = "force-dynamic";

export const GET = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "accounts:list" },
  },
  async ({ auth }) => {
    return listAccountsForUser(auth!.userId);
  }
);

export const POST = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    bodySchema: createAccountBodySchema,
    rateLimit: { limit: 30, windowMs: 60_000, keyPrefix: "accounts:create" },
  },
  async ({ auth, body }) => {
    const result = await createAccountForUser(auth!.userId, body);
    return okResult(result, { status: 201 });
  }
);
