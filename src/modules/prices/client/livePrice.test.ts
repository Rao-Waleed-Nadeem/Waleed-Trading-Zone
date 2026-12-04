import { describe, expect, it, vi } from "vitest";
import { pullLivePrice, subscribeBinanceTicker, type WebSocketLike } from "./livePrice";

describe("livePrice client", () => {
  it("pulls live quote cleanly on 200 response", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            prices: [
              {
                symbol: "XAUUSD",
                price: 2648.75,
                asOf: "2026-12-04T10:00:00.000Z",
                source: "yahoo",
              },
            ],
            asOf: "2026-12-04T10:00:00.000Z",
            source: "yahoo",
          },
          meta: { requestId: "req-1" },
        }),
        { status: 200 }
      )
    );

    const res = await pullLivePrice("XAUUSD", mockFetch);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.quote.symbol).toBe("XAUUSD");
      expect(res.quote.price).toBe(2648.75);
      expect(res.quote.source).toBe("yahoo");
    }
  });

  it("degrades gracefully with a clear message when price endpoint fails", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          error: {
            code: "PROVIDER_UNAVAILABLE",
            message: "Live price providers are unavailable. Enter Entry Price manually.",
          },
        }),
        { status: 502 }
      )
    );

    const res = await pullLivePrice("EURUSD", mockFetch);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toMatch(/manual/i);
    }
  });

  it("parses Binance miniTicker WebSocket messages and closes cleanly", () => {
    const fakeSocket: WebSocketLike = {
      onopen: null,
      onmessage: null,
      onerror: null,
      onclose: null,
      close: vi.fn(),
    };

    const statuses: string[] = [];
    const ticks: Array<{ symbol: string; price: number }> = [];
    let requestedUrl = "";

    const unsubscribe = subscribeBinanceTicker(
      "BTCUSD",
      "BTCUSDT",
      {
        onTick: (tick) => ticks.push({ symbol: tick.symbol, price: tick.price }),
        onStatus: (status) => statuses.push(status),
      },
      (url) => {
        requestedUrl = url;
        return fakeSocket;
      }
    );

    expect(requestedUrl).toBe("wss://stream.binance.com:9443/ws/btcusdt@miniTicker");
    fakeSocket.onopen?.({});
    fakeSocket.onmessage?.({
      data: JSON.stringify({ c: "97123.45", E: 1700000005000 }),
    });

    expect(statuses).toEqual(["connecting", "live"]);
    expect(ticks).toEqual([{ symbol: "BTCUSD", price: 97123.45 }]);

    unsubscribe();
    expect(fakeSocket.close).toHaveBeenCalledTimes(1);
  });
});
