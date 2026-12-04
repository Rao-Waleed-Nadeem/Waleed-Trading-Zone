import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderUnavailableError } from "@/core/http/errors";
import * as fxService from "@/modules/prices/server/fxService";
import { GET } from "./route";

describe("GET /api/v1/fx/rates", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns USD-based FX rates with 60s s-maxage Cache-Control header", async () => {
    vi.spyOn(fxService, "getUsdFxRates").mockResolvedValue({
      base: "USD",
      rates: { USD: 1, EUR: 0.9, GBP: 0.78, JPY: 150 },
      asOf: "2026-12-04T10:00:00.000Z",
      source: "frankfurter",
      cached: false,
    });

    const res = await GET(new Request("http://localhost/api/v1/fx/rates"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=60");

    const body = (await res.json()) as {
      ok: boolean;
      data: { base: string; rates: Record<string, number>; source: string; asOf: string };
      meta: { cached?: boolean };
    };
    expect(body.ok).toBe(true);
    expect(body.data.base).toBe("USD");
    expect(body.data.rates.JPY).toBe(150);
    expect(body.data.source).toBe("frankfurter");
    expect(body.meta.cached).toBe(false);
  });

  it("maps upstream provider outages to 502 PROVIDER_UNAVAILABLE", async () => {
    vi.spyOn(fxService, "getUsdFxRates").mockRejectedValue(
      new ProviderUnavailableError("FX unavailable")
    );

    const res = await GET(new Request("http://localhost/api/v1/fx/rates"));
    expect(res.status).toBe(502);

    const body = (await res.json()) as { ok: boolean; error: { code: string; message: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("PROVIDER_UNAVAILABLE");
  });
});
