import { getEnv } from "@/core/config/env";
import { ProviderUnavailableError } from "@/core/http/errors";
import type { CatalogInstrument } from "@/modules/instruments/types";
import { fetchBinancePrice } from "../providers/binance";
import { ProviderSymbolNotFoundError } from "../providers/errors";
import { type ProviderSymbolTarget, resolveProviderSymbolTarget } from "../providers/symbolMap";
import { fetchTwelveDataPrice } from "../providers/twelvedata";
import { fetchYahooPrice } from "../providers/yahoo";
import { CircuitBreaker, TtlMemoryCache } from "../resilience";
import type { PriceQuote, PriceSymbolError, PricesResponse } from "../schemas";

export const PRICE_CACHE_TTL_MS = 5_000;

export interface PriceProviderAdapter {
  name: string;
  breaker: CircuitBreaker;
  supports: (target: ProviderSymbolTarget, ctx: { twelveDataKey?: string }) => boolean;
  fetchQuote: (
    target: ProviderSymbolTarget,
    ctx: { fetchImpl?: typeof fetch; now?: () => Date; twelveDataKey?: string }
  ) => Promise<Omit<PriceQuote, "cached">>;
}

const isTrippableProviderError = (error: unknown): boolean =>
  !(error instanceof ProviderSymbolNotFoundError);

const defaultPriceProviders: readonly PriceProviderAdapter[] = [
  {
    name: "yahoo",
    breaker: new CircuitBreaker({
      name: "prices:yahoo",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
      shouldTrip: isTrippableProviderError,
    }),
    supports: (target) => Boolean(target.yahooSymbol),
    fetchQuote: (target, ctx) =>
      fetchYahooPrice(target.symbol, target.yahooSymbol!, {
        fetchImpl: ctx.fetchImpl,
        now: ctx.now,
      }),
  },
  {
    name: "binance",
    breaker: new CircuitBreaker({
      name: "prices:binance",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
      shouldTrip: isTrippableProviderError,
    }),
    supports: (target) => Boolean(target.binanceSymbol),
    fetchQuote: (target, ctx) =>
      fetchBinancePrice(target.symbol, target.binanceSymbol!, {
        fetchImpl: ctx.fetchImpl,
        now: ctx.now,
      }),
  },
  {
    name: "twelvedata",
    breaker: new CircuitBreaker({
      name: "prices:twelvedata",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
      shouldTrip: isTrippableProviderError,
    }),
    supports: (target, ctx) => Boolean(ctx.twelveDataKey && target.twelveDataSymbol),
    fetchQuote: (target, ctx) =>
      fetchTwelveDataPrice(target.symbol, target.twelveDataSymbol!, {
        apiKey: ctx.twelveDataKey,
        fetchImpl: ctx.fetchImpl,
        now: ctx.now,
      }),
  },
];

let sharedPriceCache = new TtlMemoryCache<string, Omit<PriceQuote, "cached">>();

export interface GetPricesOptions {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  twelveDataKey?: string;
  providers?: readonly PriceProviderAdapter[];
  cache?: TtlMemoryCache<string, Omit<PriceQuote, "cached">>;
  catalogBySymbol?: ReadonlyMap<string, CatalogInstrument>;
  bypassCache?: boolean;
}

export interface GetPricesResult extends PricesResponse {
  allFromCache: boolean;
}

async function fetchSingleSymbolWithFallback(
  target: ProviderSymbolTarget,
  providers: readonly PriceProviderAdapter[],
  ctx: { fetchImpl?: typeof fetch; now?: () => Date; twelveDataKey?: string }
): Promise<Omit<PriceQuote, "cached">> {
  const attemptedErrors: string[] = [];

  for (const provider of providers) {
    if (!provider.supports(target, { twelveDataKey: ctx.twelveDataKey })) {
      continue;
    }

    try {
      return await provider.breaker.execute(() => provider.fetchQuote(target, ctx));
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Upstream failure";
      attemptedErrors.push(`${provider.name}: ${msg}`);
    }
  }

  throw new Error(
    attemptedErrors.length > 0
      ? attemptedErrors.join("; ")
      : `No price provider configured for symbol ${target.symbol}`
  );
}

export async function getPricesForSymbols(
  symbols: readonly string[],
  options: GetPricesOptions = {}
): Promise<GetPricesResult> {
  const cache = options.cache ?? sharedPriceCache;
  const providers = options.providers ?? defaultPriceProviders;
  const twelveDataKey =
    options.twelveDataKey !== undefined ? options.twelveDataKey : getEnv().TWELVEDATA_KEY;

  const prices: PriceQuote[] = [];
  const errors: PriceSymbolError[] = [];

  const results = await Promise.all(
    symbols.map(async (rawSymbol) => {
      const target = resolveProviderSymbolTarget(
        rawSymbol,
        options.catalogBySymbol?.get(rawSymbol.toUpperCase())
      );

      if (!options.bypassCache) {
        const cached = cache.getFresh(target.symbol);
        if (cached) {
          return { kind: "quote" as const, quote: { ...cached, cached: true } };
        }
      }

      try {
        const quote = await fetchSingleSymbolWithFallback(target, providers, {
          fetchImpl: options.fetchImpl,
          now: options.now,
          twelveDataKey,
        });
        cache.set(target.symbol, quote, PRICE_CACHE_TTL_MS);
        return { kind: "quote" as const, quote: { ...quote, cached: false } };
      } catch (error) {
        return {
          kind: "error" as const,
          error: {
            symbol: target.symbol,
            message:
              error instanceof Error
                ? error.message
                : `Unable to fetch live price for ${target.symbol}`,
          },
        };
      }
    })
  );

  for (const item of results) {
    if (item.kind === "quote") {
      prices.push(item.quote);
    } else {
      errors.push(item.error);
    }
  }

  if (prices.length === 0) {
    throw new ProviderUnavailableError(
      "Live price providers are unavailable for the requested symbol(s). You can enter Entry Price manually.",
      errors.map((err) => ({ path: err.symbol, message: err.message }))
    );
  }

  const sources = Array.from(new Set(prices.map((q) => q.source)));
  const latestAsOf =
    prices
      .map((q) => q.asOf)
      .sort()
      .at(-1) ?? (options.now ?? (() => new Date()))().toISOString();

  return {
    prices,
    ...(errors.length > 0 ? { errors } : {}),
    asOf: latestAsOf,
    source: sources.join(","),
    allFromCache: prices.every((q) => Boolean(q.cached)),
  };
}

export function resetPriceServiceForTests(now?: () => number): void {
  sharedPriceCache = new TtlMemoryCache<string, Omit<PriceQuote, "cached">>(now);
  for (const provider of defaultPriceProviders) {
    provider.breaker.reset();
  }
}
