import { resolveRequestAuth } from "@/core/auth/resolver";
import { okResult, withHandler } from "@/core/http/withHandler";
import { createInstrumentBodySchema, instrumentsQuerySchema } from "@/modules/instruments/schemas";
import {
  createUserInstrument,
  queryCatalogInstruments,
} from "@/modules/instruments/server/catalogService";

export const dynamic = "force-dynamic";

export const GET = withHandler(
  {
    auth: "optional",
    authResolver: (req) => resolveRequestAuth(req),
    querySchema: instrumentsQuerySchema,
    rateLimit: { limit: 120, windowMs: 60_000, keyPrefix: "instruments:search" },
  },
  async ({ auth, query }) => {
    const items = await queryCatalogInstruments({
      query: query.query,
      assetClass: query.class,
      limit: query.limit,
      userId: auth?.userId ?? null,
      scope: query.scope ?? "all",
    });

    return okResult(
      {
        instruments: items,
        count: items.length,
      },
      auth
        ? {
            headers: {
              "Cache-Control": "private, no-store",
            },
          }
        : undefined
    );
  }
);

export const POST = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    bodySchema: createInstrumentBodySchema,
    rateLimit: { limit: 30, windowMs: 60_000, keyPrefix: "instruments:create" },
  },
  async ({ auth, body }) => {
    const instrument = await createUserInstrument(auth!.userId, body);
    return okResult({ instrument }, { status: 201 });
  }
);
