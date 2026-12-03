import { withHandler } from "@/core/http/withHandler";
import { instrumentsQuerySchema } from "@/modules/instruments/schemas";
import { queryCatalogInstruments } from "@/modules/instruments/server/catalogService";

export const dynamic = "force-dynamic";

export const GET = withHandler(
  {
    auth: "public",
    querySchema: instrumentsQuerySchema,
    rateLimit: { limit: 120, windowMs: 60_000, keyPrefix: "instruments:search" },
  },
  async ({ query }) => {
    const items = await queryCatalogInstruments({
      query: query.query,
      assetClass: query.class,
      limit: query.limit,
    });

    return {
      instruments: items,
      count: items.length,
    };
  }
);
