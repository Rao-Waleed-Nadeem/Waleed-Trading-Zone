import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderUnavailableError } from "@/core/http/errors";
import * as priceService from "@/modules/prices/server/priceService";
import { GET } from "./route";

describe("GET /api/v1/prices", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns prices with asOf, source, and s-maxage=5 Cache-Control header", async () => {
    const spy = vi.spyOn(priceService, "getPricesForSymbols").mockResolvedValue({
      prices: [
        {
          symbol: "EURUSD",
          price: 1.1025,
          asOf: "2026-12-04T10:00:00.000Z",
          source: "yahoo",
          cached: false,
        },
        {
          symbol: "XAUUSD",
          price: 2650.2,
          asOf: "2026-12-04T10:00:00.000Z",
          source: "yahoo",
          cached: false,
        },
      ],
      asOf: "2026-12-04T10:00:00.000Z",
      source: "yahoo",
      allFromCache: false,
    });

    const res = await GET(new Request("http://localhost/api/v1/prices?symbols=eurusd, xauusd"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=5");
    expect(spy).toHaveBeenCalledWith(["EURUSD", "XAUUSD"]);

    const body = (await res.json()) as {
      ok: boolean;
      data: {
        prices: Array<{ symbol: string; price: number }>;
        asOf: string;
        source: string;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.prices).toHaveLength(2);
    expect(body.data.asOf).toBe("2026-12-04T10:00:00.000Z");
    expect(body.data.source).toBe("yahoo");
  });

  it("returns 400 VALIDATION_ERROR when symbols query is missing or invalid", async () => {
    const missing = await GET(new Request("http://localhost/api/v1/prices"));
    expect(missing.status).toBe(400);

    const invalid = await GET(new Request("http://localhost/api/v1/prices?symbols=BAD$$$"));
    expect(invalid.status).toBe(400);
  });

  it("returns 502 PROVIDER_UNAVAILABLE when upstream providers fail", async () => {
    vi.spyOn(priceService, "getPricesForSymbols").mockRejectedValue(
      new ProviderUnavailableError("Providers unavailable")
    );

    const res = await GET(new Request("http://localhost/api/v1/prices?symbols=EURUSD"));
    expect(res.status).toBe(502);

    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("PROVIDER_UNAVAILABLE");
  });
});
