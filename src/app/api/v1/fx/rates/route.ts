import { okResult, withHandler } from "@/core/http/withHandler";
import { getUsdFxRates } from "@/modules/prices/server/fxService";

export const dynamic = "force-dynamic";

const FX_CACHE_CONTROL = "public, s-maxage=60, stale-while-revalidate=30";

export const GET = withHandler(
  {
    auth: "public",
    rateLimit: { limit: 120, windowMs: 60_000, keyPrefix: "fx:rates" },
  },
  async () => {
    const rates = await getUsdFxRates();
    return okResult(rates, {
      cached: Boolean(rates.cached),
      headers: {
        "Cache-Control": FX_CACHE_CONTROL,
      },
    });
  }
);
