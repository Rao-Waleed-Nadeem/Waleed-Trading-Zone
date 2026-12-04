import { ProviderUnavailableError } from "@/core/http/errors";
import { fetchFrankfurterUsdRates } from "../providers/frankfurter";
import { fetchOpenErApiUsdRates } from "../providers/openErApi";
import { CircuitBreaker, TtlMemoryCache } from "../resilience";
import type { FxRatesResponse } from "../schemas";

export const FX_CACHE_TTL_MS = 60_000;
const FX_CACHE_KEY = "USD";

export interface FxProviderAdapter {
  name: string;
  breaker: CircuitBreaker;
  fetchUsdRates: (options?: {
    fetchImpl?: typeof fetch;
    now?: () => Date;
  }) => Promise<Omit<FxRatesResponse, "cached">>;
}

const defaultProviders: readonly FxProviderAdapter[] = [
  {
    name: "frankfurter",
    breaker: new CircuitBreaker({
      name: "fx:frankfurter",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
    }),
    fetchUsdRates: fetchFrankfurterUsdRates,
  },
  {
    name: "open-er-api",
    breaker: new CircuitBreaker({
      name: "fx:open-er-api",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
    }),
    fetchUsdRates: fetchOpenErApiUsdRates,
  },
];

let sharedCache = new TtlMemoryCache<string, Omit<FxRatesResponse, "cached">>();
let inFlightFxPromise: Promise<Omit<FxRatesResponse, "cached">> | null = null;

export interface GetUsdFxRatesOptions {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  providers?: readonly FxProviderAdapter[];
  cache?: TtlMemoryCache<string, Omit<FxRatesResponse, "cached">>;
  bypassCache?: boolean;
}

export async function getUsdFxRates(options: GetUsdFxRatesOptions = {}): Promise<FxRatesResponse> {
  const cache = options.cache ?? sharedCache;
  if (!options.bypassCache) {
    const cached = cache.getFresh(FX_CACHE_KEY);
    if (cached) {
      return { ...cached, cached: true };
    }
  }

  const useSharedFlight = !options.providers && !options.cache && !options.fetchImpl;
  if (useSharedFlight && inFlightFxPromise) {
    const result = await inFlightFxPromise;
    return { ...result, cached: true };
  }

  const runFetch = async (): Promise<Omit<FxRatesResponse, "cached">> => {
    const providers = options.providers ?? defaultProviders;
    const failureReasons: Array<{ path?: string; message: string }> = [];

    for (const provider of providers) {
      try {
        const snapshot = await provider.breaker.execute(() =>
          provider.fetchUsdRates({
            fetchImpl: options.fetchImpl,
            now: options.now,
          })
        );
        cache.set(FX_CACHE_KEY, snapshot, FX_CACHE_TTL_MS);
        return snapshot;
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Unknown FX provider error";
        failureReasons.push({ path: provider.name, message: msg });
      }
    }

    throw new ProviderUnavailableError(
      "Unable to fetch live FX rates from upstream providers. Cached or manual rates remain available.",
      failureReasons
    );
  };

  if (!useSharedFlight) {
    const result = await runFetch();
    return { ...result, cached: false };
  }

  inFlightFxPromise = runFetch();
  try {
    const result = await inFlightFxPromise;
    return { ...result, cached: false };
  } finally {
    inFlightFxPromise = null;
  }
}

export function resetFxServiceForTests(now?: () => number): void {
  sharedCache = new TtlMemoryCache<string, Omit<FxRatesResponse, "cached">>(now);
  inFlightFxPromise = null;
  for (const provider of defaultProviders) {
    provider.breaker.reset();
  }
}
