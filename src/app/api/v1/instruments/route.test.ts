import { afterEach, describe, expect, it, vi } from "vitest";
import * as catalogService from "@/modules/instruments/server/catalogService";
import { BUNDLED_SEED_INSTRUMENTS } from "@/modules/instruments/seed";
import { GET } from "./route";

describe("GET /api/v1/instruments", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns ranked matching instruments in standard envelope", async () => {
    const xau = BUNDLED_SEED_INSTRUMENTS.find((item) => item.symbol === "XAUUSD")!;
    const spy = vi.spyOn(catalogService, "queryCatalogInstruments").mockResolvedValue([xau]);

    const res = await GET(new Request("http://localhost/api/v1/instruments?query=xau&limit=10"));
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith({
      query: "xau",
      assetClass: undefined,
      limit: 10,
    });

    const body = (await res.json()) as {
      ok: boolean;
      data: { count: number; instruments: Array<{ symbol: string }> };
    };
    expect(body.ok).toBe(true);
    expect(body.data.count).toBe(1);
    expect(body.data.instruments[0]?.symbol).toBe("XAUUSD");
  });

  it("returns 400 VALIDATION_ERROR on invalid class or limit", async () => {
    const res = await GET(
      new Request("http://localhost/api/v1/instruments?class=invalid_class&limit=500")
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });
});
