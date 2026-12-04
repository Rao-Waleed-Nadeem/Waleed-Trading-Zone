import { afterEach, describe, expect, it, vi } from "vitest";
import * as authResolver from "@/core/auth/resolver";
import { BUNDLED_SEED_INSTRUMENTS } from "@/modules/instruments/seed";
import * as catalogService from "@/modules/instruments/server/catalogService";
import { GET, POST } from "./route";

describe("/api/v1/instruments", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("GET returns ranked matching instruments in standard envelope", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue(null);
    const xau = BUNDLED_SEED_INSTRUMENTS.find((item) => item.symbol === "XAUUSD")!;
    const spy = vi.spyOn(catalogService, "queryCatalogInstruments").mockResolvedValue([xau]);

    const res = await GET(new Request("http://localhost/api/v1/instruments?query=xau&limit=10"));
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith({
      query: "xau",
      assetClass: undefined,
      limit: 10,
      userId: null,
      scope: "all",
    });

    const body = (await res.json()) as {
      ok: boolean;
      data: { count: number; instruments: Array<{ symbol: string }> };
    };
    expect(body.ok).toBe(true);
    expect(body.data.count).toBe(1);
    expect(body.data.instruments[0]?.symbol).toBe("XAUUSD");
  });

  it("GET returns 400 VALIDATION_ERROR on invalid class or limit", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue(null);
    const res = await GET(
      new Request("http://localhost/api/v1/instruments?class=invalid_class&limit=500")
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });

  it("POST requires authentication and creates user instrument cleanly", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue(null);
    const unauthRes = await POST(
      new Request("http://localhost/api/v1/instruments", {
        method: "POST",
        body: JSON.stringify({
          symbol: "AAPL",
          name: "Apple Inc.",
          assetClass: "stock",
          quoteCcy: "USD",
          contractSize: 1,
          pipSize: 0.01,
          digits: 2,
          volumeMin: 1,
          volumeStep: 1,
          volumeMax: 10000,
          source: "yahoo",
          verified: false,
        }),
      })
    );
    expect(unauthRes.status).toBe(401);

    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      source: "session",
    });

    const createSpy = vi.spyOn(catalogService, "createUserInstrument").mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000222",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetClass: "stock",
      quoteCcy: "USD",
      contractSize: 1,
      pipSize: 0.01,
      digits: 2,
      volumeMin: 1,
      volumeStep: 1,
      volumeMax: 10000,
      yahooSymbol: "AAPL",
      source: "yahoo",
      verified: false,
    });

    const authRes = await POST(
      new Request("http://localhost/api/v1/instruments", {
        method: "POST",
        body: JSON.stringify({
          symbol: "aapl",
          name: "Apple Inc.",
          assetClass: "stock",
          quoteCcy: "usd",
          contractSize: 1,
          pipSize: 0.01,
          digits: 2,
          volumeMin: 1,
          volumeStep: 1,
          volumeMax: 10000,
          yahooSymbol: "AAPL",
          source: "yahoo",
          verified: false,
        }),
      })
    );
    expect(authRes.status).toBe(201);
    expect(createSpy).toHaveBeenCalledWith(
      "00000000-0000-4000-8000-000000000001",
      expect.objectContaining({ symbol: "AAPL", quoteCcy: "USD", yahooSymbol: "AAPL" })
    );
  });
});
