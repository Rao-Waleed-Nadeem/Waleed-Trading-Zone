import { okResult, withHandler } from "@/core/http/withHandler";
import { getFullCatalog, matchesIfNoneMatch } from "@/modules/instruments/server/catalogService";

export const dynamic = "force-dynamic";

const CATALOG_CACHE_CONTROL = "public, max-age=0, s-maxage=30, stale-while-revalidate=60";

export const GET = withHandler(
  {
    auth: "public",
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "instruments:catalog" },
  },
  async ({ req }) => {
    const catalog = await getFullCatalog();
    const ifNoneMatch = req.headers.get("if-none-match");

    if (matchesIfNoneMatch(ifNoneMatch, catalog.etag)) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: catalog.etag,
          "Cache-Control": CATALOG_CACHE_CONTROL,
        },
      });
    }

    return okResult(catalog, {
      headers: {
        ETag: catalog.etag,
        "Cache-Control": CATALOG_CACHE_CONTROL,
      },
    });
  }
);
