import { resolveRequestAuth } from "@/core/auth/resolver";
import { ValidationError } from "@/core/http/errors";
import { okResult, withHandler } from "@/core/http/withHandler";
import {
  createBrokerProfileBodySchema,
  updateBrokerProfileBodySchema,
  updateBrokerProfileQuerySchema,
} from "@/modules/broker-profiles/schemas";
import {
  createBrokerProfileForUser,
  listBrokerProfilesForUser,
  updateBrokerProfileForUser,
} from "@/modules/broker-profiles/server/brokerProfileService";

export const dynamic = "force-dynamic";

export const GET = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "broker-profiles:list" },
  },
  async ({ auth }) => {
    return listBrokerProfilesForUser(auth!.userId);
  }
);

export const POST = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    bodySchema: createBrokerProfileBodySchema,
    rateLimit: { limit: 30, windowMs: 60_000, keyPrefix: "broker-profiles:create" },
  },
  async ({ auth, body }) => {
    const result = await createBrokerProfileForUser(auth!.userId, body);
    return okResult(result, { status: 201 });
  }
);

export const PATCH = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    querySchema: updateBrokerProfileQuerySchema,
    bodySchema: updateBrokerProfileBodySchema,
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "broker-profiles:update" },
  },
  async ({ auth, query, body }) => {
    const profileId = query.id ?? body.id;
    if (!profileId) {
      throw new ValidationError("Broker profile id is required (query ?id= or body.id)");
    }
    return updateBrokerProfileForUser(auth!.userId, profileId, body);
  }
);
