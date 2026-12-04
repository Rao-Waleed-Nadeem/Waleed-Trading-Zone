import type { PriceQuote } from "../schemas";

export type PullLivePriceResult =
  | {
      ok: true;
      quote: PriceQuote;
    }
  | {
      ok: false;
      message: string;
    };

export async function pullLivePrice(
  symbol: string,
  fetchImpl?: typeof fetch
): Promise<PullLivePriceResult> {
  const fetchFn = fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);
  if (!fetchFn) {
    return { ok: false, message: "Network fetch is unavailable. Enter Entry Price manually." };
  }

  const normalized = symbol.trim().toUpperCase();
  if (!normalized) {
    return { ok: false, message: "Select an instrument first." };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_000);

  try {
    const response = await fetchFn(`/api/v1/prices?symbols=${encodeURIComponent(normalized)}`, {
      cache: "no-store",
      signal: controller.signal,
    });

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const apiMessage =
        payload &&
        typeof payload === "object" &&
        "error" in payload &&
        payload.error &&
        typeof payload.error === "object" &&
        "message" in payload.error &&
        typeof payload.error.message === "string"
          ? payload.error.message
          : null;
      return {
        ok: false,
        message:
          apiMessage ??
          `Live price unavailable (HTTP ${response.status}). Enter Entry Price manually.`,
      };
    }

    if (
      !payload ||
      typeof payload !== "object" ||
      !("ok" in payload) ||
      payload.ok !== true ||
      !("data" in payload)
    ) {
      return {
        ok: false,
        message: "Live price response was malformed. Enter Entry Price manually.",
      };
    }

    const { pricesResponseSchema } = await import("../schemas");
    const parsed = pricesResponseSchema.safeParse(payload.data);
    if (!parsed.success) {
      return {
        ok: false,
        message: "Live price response failed validation. Enter Entry Price manually.",
      };
    }

    const quote = parsed.data.prices.find((q) => q.symbol === normalized) ?? parsed.data.prices[0];
    if (!quote) {
      const symbolErr = parsed.data.errors?.find((e) => e.symbol === normalized);
      return {
        ok: false,
        message:
          symbolErr?.message ??
          `Live quote unavailable for ${normalized}. Enter Entry Price manually.`,
      };
    }

    return { ok: true, quote };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "AbortError"
        ? "Live price request timed out."
        : "Unable to reach live price service.";
    return {
      ok: false,
      message: `${reason} Enter Entry Price manually.`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export type StreamConnectionStatus = "connecting" | "live" | "unavailable" | "closed";

export interface LiveTickUpdate {
  symbol: string;
  price: number;
  asOf: string;
  source: "binance-ws";
}

export interface WebSocketLike {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: unknown) => void) | null;
  close: () => void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

function createBrowserWebSocket(url: string): WebSocketLike {
  const ws = new WebSocket(url);
  const adapter: WebSocketLike = {
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    close: () => ws.close(),
  };
  ws.onopen = (ev) => adapter.onopen?.(ev);
  ws.onmessage = (ev) => adapter.onmessage?.(ev);
  ws.onerror = (ev) => adapter.onerror?.(ev);
  ws.onclose = (ev) => adapter.onclose?.(ev);
  return adapter;
}

export function buildBinanceMiniTickerUrl(binanceSymbol: string): string {
  return `wss://stream.binance.com:9443/ws/${binanceSymbol.trim().toLowerCase()}@miniTicker`;
}

/**
 * Connects directly from the browser to Binance public miniTicker WebSocket
 * for crypto pairs. Never mutates user inputs directly; emits ticks cleanly and
 * degrades to "unavailable" if blocked or offline.
 */
export function subscribeBinanceTicker(
  canonicalSymbol: string,
  binanceSymbol: string,
  handlers: {
    onTick: (tick: LiveTickUpdate) => void;
    onStatus?: (status: StreamConnectionStatus, reason?: string) => void;
  },
  wsFactory?: WebSocketFactory
): () => void {
  const createWs: WebSocketFactory | null =
    wsFactory ?? (typeof WebSocket !== "undefined" ? createBrowserWebSocket : null);

  if (!createWs) {
    handlers.onStatus?.("unavailable", "WebSocket unavailable");
    return () => {};
  }

  let closedByCaller = false;
  let receivedTick = false;
  let socket: WebSocketLike;

  handlers.onStatus?.("connecting");

  try {
    socket = createWs(buildBinanceMiniTickerUrl(binanceSymbol));
  } catch {
    handlers.onStatus?.("unavailable", "Unable to open Binance live stream");
    return () => {};
  }

  socket.onopen = () => {
    if (!closedByCaller) {
      handlers.onStatus?.("live");
    }
  };

  socket.onmessage = (event) => {
    if (closedByCaller || typeof event.data !== "string") {
      return;
    }
    try {
      const parsed = JSON.parse(event.data) as { c?: unknown; E?: unknown };
      const price = typeof parsed.c === "string" ? Number(parsed.c) : Number.NaN;
      if (!Number.isFinite(price) || price <= 0) {
        return;
      }
      const timestampMs =
        typeof parsed.E === "number" && Number.isFinite(parsed.E) && parsed.E > 0
          ? parsed.E
          : Date.now();
      receivedTick = true;
      handlers.onTick({
        symbol: canonicalSymbol,
        price,
        asOf: new Date(timestampMs).toISOString(),
        source: "binance-ws",
      });
    } catch {
      // Ignore malformed stream frames safely
    }
  };

  socket.onerror = () => {
    if (!closedByCaller && !receivedTick) {
      handlers.onStatus?.("unavailable", "Binance stream unreachable");
    }
  };

  socket.onclose = () => {
    if (!closedByCaller) {
      handlers.onStatus?.(
        receivedTick ? "closed" : "unavailable",
        receivedTick ? "Stream disconnected" : "Binance stream unavailable"
      );
    }
  };

  return () => {
    closedByCaller = true;
    try {
      socket.close();
    } catch {
      // Ignore close errors
    }
  };
}
