import { z } from "zod";
import { fetchWithTimeoutAndRetry, UpstreamHttpError } from "../resilience";
import type { PriceQuote } from "../schemas";
import { ProviderSymbolNotFoundError } from "./errors";
import type { PriceProviderFetchOptions } from "./yahoo";

const binanceTickerSchema = z.object({
  symbol: z.string().min(1),
  price: z.string().min(1),
});

export async function fetchBinancePrice(
  canonicalSymbol: string,
  binanceSymbol: string,
  options: PriceProviderFetchOptions = {}
): Promise<Omit<PriceQuote, "cached">> {
  const url = `https://api.binance.com/api/v3/ticker/price?symbol=${encodeURIComponent(
    binanceSymbol
  )}`;

  let response: Response;
  try {
    response = await fetchWithTimeoutAndRetry(
      url,
      {
        headers: {
          Accept: "application/json",
        },
        cache: "no-store",
      },
      {
        provider: "binance",
        timeoutMs: options.timeoutMs ?? 4_000,
        retries: 1,
        fetchImpl: options.fetchImpl,
      }
    );
  } catch (error) {
    if (error instanceof UpstreamHttpError && error.status === 400) {
      throw new ProviderSymbolNotFoundError("binance", binanceSymbol);
    }
    throw error;
  }

  const json: unknown = await response.json();
  const parsed = binanceTickerSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`Binance returned an unexpected payload for ${binanceSymbol}`);
  }

  const numericPrice = Number(parsed.data.price);
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    throw new Error(`Binance returned invalid price for ${binanceSymbol}`);
  }

  return {
    symbol: canonicalSymbol,
    price: numericPrice,
    asOf: (options.now ?? (() => new Date()))().toISOString(),
    source: "binance",
    providerSymbol: parsed.data.symbol,
  };
}
