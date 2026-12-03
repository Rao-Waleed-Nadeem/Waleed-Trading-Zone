import { afterEach, describe, expect, it, vi } from "vitest";
import * as catalogService from "@/modules/instruments/server/catalogService";
import { BUNDLED_SEED_INSTRUMENTS } from "@/modules/instruments/seed";
import { GET } from "./route";

describe("GET /api/v1/instruments/catalog", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns full catalog with ETag and Cache-Control headers, and 304 when If-None-Match matches", async () => {
    const items = BUNDLED_SEED_INSTRUMENTS.slice(0, 3);
    const etag = catalogService.computeCatalogEtag(items);

    vi.spyOn(catalogService, "getFullCatalog").mockResolvedValue({
      version: 1,
      etag,
      count: items.length,
      instruments: items,
    });

    const res200 = await GET(new Request("http://localhost/api/v1/instruments/catalog"));
    expect(res200.status).toBe(200);
    expect(res200.headers.get("etag")).toBe(etag);
    expect(res200.headers.get("cache-control")).toContain("s-maxage=3600");

    const body = (await res200.json()) as {
      ok: boolean;
      data: { version: number; etag: string; count: number; instruments: unknown[] };
    };
    expect(body.ok).toBe(true);
    expect(body.data.etag).toBe(etag);
    expect(body.data.count).toBe(3);

    const res304 = await GET(
      new Request("http://localhost/api/v1/instruments/catalog", {
        headers: { "if-none-match": etag },
      })
    );
    expect(res304.status).toBe(304);
    expect(res304.headers.get("etag")).toBe(etag);
  });
});
