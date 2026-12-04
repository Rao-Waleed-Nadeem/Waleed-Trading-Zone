import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderUnavailableError } from "@/core/http/errors";
import * as lookupService from "@/modules/instruments/server/lookupService";
import { POST } from "./route";

describe("POST /api/v1/instruments/lookup", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns ranked lookup candidates with proposedSpec and needsVerification", async () => {
    const spy = vi.spyOn(lookupService, "lookupInstrumentsOnline").mockResolvedValue({
      query: "AAPL",
      candidates: [
        {
          symbol: "AAPL",
          name: "Apple Inc.",
          assetClass: "stock",
          quoteCcy: "USD",
          exchange: "NASDAQ",
          yahooSymbol: "AAPL",
          source: "yahoo",
          proposedSpec: {
            contractSize: 1,
            pipSize: 0.01,
            digits: 2,
            volumeMin: 1,
            volumeStep: 1,
            volumeMax: 10000,
          },
          confidence: 0.96,
          needsVerification: true,
        },
      ],
    });

    const res = await POST(
      new Request("http://localhost/api/v1/instruments/lookup", {
        method: "POST",
        body: JSON.stringify({ query: "AAPL" }),
      })
    );
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith("AAPL");

    const body = (await res.json()) as {
      ok: boolean;
      data: { candidates: Array<{ symbol: string; needsVerification: boolean }> };
    };
    expect(body.ok).toBe(true);
    expect(body.data.candidates[0]?.symbol).toBe("AAPL");
    expect(body.data.candidates[0]?.needsVerification).toBe(true);
  });

  it("returns 400 VALIDATION_ERROR for empty query and 502 PROVIDER_UNAVAILABLE on outage", async () => {
    const badRes = await POST(
      new Request("http://localhost/api/v1/instruments/lookup", {
        method: "POST",
        body: JSON.stringify({ query: "   " }),
      })
    );
    expect(badRes.status).toBe(400);

    vi.spyOn(lookupService, "lookupInstrumentsOnline").mockRejectedValue(
      new ProviderUnavailableError("Providers down")
    );

    const errRes = await POST(
      new Request("http://localhost/api/v1/instruments/lookup", {
        method: "POST",
        body: JSON.stringify({ query: "AAPL" }),
      })
    );
    expect(errRes.status).toBe(502);
    const errBody = (await errRes.json()) as { error: { code: string } };
    expect(errBody.error.code).toBe("PROVIDER_UNAVAILABLE");
  });
});
