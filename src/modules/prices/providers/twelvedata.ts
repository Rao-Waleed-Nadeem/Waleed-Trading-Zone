import { z } from "zod";
import { fetchWithTimeoutAndRetry } from "../resilience";
import type { PriceQuote } from "../schemas";
import { ProviderSymbolNotFoundError } from "./errors";
import type { PriceProviderFetchOptions } from "./yahoo";

const twelveDataSuccessSchema = z.object({
  price: z.string().min(1),
});

const twelveDataErrorSchema = z.object({
  code: z.number().optional(),
  status: z.literal("error"),
  message: z.string().optional(),
});

export interface TwelveDataFetchOptions extends PriceProviderFetchOptions {
  apiKey?: string;
}

export async function fetchTwelveDataPrice(
  canonicalSymbol: string,
  twelveDataSymbol: string,
  options: TwelveDataFetchOptions = {}
): Promise<Omit<PriceQuote, "cached">> {
  const apiKey = options.apiKey;
  if (!apiKey) {
    throw new Error("Twelve Data API key not configured");
  }

  const url = `https://api.twelvedata.com/price?symbol=${encodeURIComponent(
    twelveDataSymbol
  )}&apikey=${encodeURIComponent(apiKey)}`;

  const response = await fetchWithTimeoutAndRetry(
    url,
    {
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
    },
    {
      provider: "twelvedata",
      timeoutMs: options.timeoutMs ?? 4_000,
      retries: 1,
      fetchImpl: options.fetchImpl,
    }
  );

  const json: unknown = await response.json();

  const errParsed = twelveDataErrorSchema.safeParse(json);
  if (errParsed.success) {
    if (errParsed.data.code === 400 || errParsed.data.code === 404) {
      throw new ProviderSymbolNotFoundError("twelvedata", twelveDataSymbol, errParsed.data.message);
    }
    throw new Error(errParsed.data.message ?? "Twelve Data returned an upstream error");
  }

  const parsed = twelveDataSuccessSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`Twelve Data returned an unexpected payload for ${twelveDataSymbol}`);
  }

  const numericPrice = Number(parsed.data.price);
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    throw new Error(`Twelve Data returned invalid price for ${twelveDataSymbol}`);
  }

  return {
    symbol: canonicalSymbol,
    price: numericPrice,
    asOf: (options.now ?? (() => new Date()))().toISOString(),
    source: "twelvedata",
    providerSymbol: twelveDataSymbol,
  };
}
