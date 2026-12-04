import { okResult, withHandler } from "@/core/http/withHandler";
import { parseSymbolsParam, pricesQuerySchema } from "@/modules/prices/schemas";
import { getPricesForSymbols } from "@/modules/prices/server/priceService";

export const dynamic = "force-dynamic";

const PRICES_CACHE_CONTROL = "public, s-maxage=5, stale-while-revalidate=10";

export const GET = withHandler(
  {
    auth: "public",
    querySchema: pricesQuerySchema,
    rateLimit: { limit: 120, windowMs: 60_000, keyPrefix: "prices:quotes" },
  },
  async ({ query }) => {
    const symbols = parseSymbolsParam(query.symbols);
    const result = await getPricesForSymbols(symbols);

    return okResult(
      {
        prices: result.prices,
        ...(result.errors ? { errors: result.errors } : {}),
        asOf: result.asOf,
        source: result.source,
      },
      {
        cached: result.allFromCache,
        headers: {
          "Cache-Control": PRICES_CACHE_CONTROL,
        },
      }
    );
  }
);
