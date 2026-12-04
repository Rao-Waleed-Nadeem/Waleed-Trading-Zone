import { z } from "zod";
import { fetchWithTimeoutAndRetry, TtlMemoryCache } from "@/modules/prices/resilience";
import type { LookupCandidateRaw } from "./defaults";
import type { LookupProviderOptions } from "./yahooLookup";

const BINANCE_EXCHANGE_INFO_URLS = [
  "https://data-api.binance.vision/api/v3/exchangeInfo?permissions=SPOT",
  "https://api.binance.com/api/v3/exchangeInfo?permissions=SPOT",
] as const;

const EXCHANGE_INFO_TTL_MS = 6 * 60 * 60 * 1_000; // 6 hours per 04_API_SPEC.md
const CACHE_KEY = "spot-usdt-pairs";

const binanceSymbolSchema = z.object({
  symbol: z.string().min(1),
  status: z.string(),
  baseAsset: z.string().min(1),
  quoteAsset: z.string().min(1),
});

const binanceExchangeInfoSchema = z.object({
  symbols: z.array(binanceSymbolSchema),
});

export interface BinancePairEntry {
  binanceSymbol: string;
  canonicalSymbol: string;
  baseAsset: string;
  quoteAsset: string;
}

let exchangeInfoCache = new TtlMemoryCache<string, BinancePairEntry[]>();

async function loadBinancePairs(options: LookupProviderOptions = {}): Promise<BinancePairEntry[]> {
  const useSharedCache = !options.fetchImpl;
  if (useSharedCache) {
    const cached = exchangeInfoCache.getFresh(CACHE_KEY);
    if (cached) {
      return cached;
    }
  }

  let lastError: unknown;
  for (const url of BINANCE_EXCHANGE_INFO_URLS) {
    try {
      const response = await fetchWithTimeoutAndRetry(
        url,
        {
          headers: { Accept: "application/json" },
          cache: "no-store",
        },
        {
          provider: "binance-lookup",
          timeoutMs: options.timeoutMs ?? 4_000,
          retries: 1,
          fetchImpl: options.fetchImpl,
        }
      );

      const json: unknown = await response.json();
      const parsed = binanceExchangeInfoSchema.safeParse(json);
      if (!parsed.success) {
        throw new Error("Binance exchangeInfo returned unexpected payload");
      }

      const entries: BinancePairEntry[] = [];
      for (const row of parsed.data.symbols) {
        if (row.status !== "TRADING") {
          continue;
        }
        const quote = row.quoteAsset.toUpperCase();
        const base = row.baseAsset.toUpperCase();
        if (quote !== "USDT" && quote !== "USD") {
          continue;
        }
        entries.push({
          binanceSymbol: row.symbol.toUpperCase(),
          canonicalSymbol: `${base}USD`,
          baseAsset: base,
          quoteAsset: quote,
        });
      }

      if (useSharedCache) {
        exchangeInfoCache.set(CACHE_KEY, entries, EXCHANGE_INFO_TTL_MS);
      }
      return entries;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Binance exchangeInfo unavailable");
}

export async function lookupBinanceInstruments(
  query: string,
  options: LookupProviderOptions = {}
): Promise<LookupCandidateRaw[]> {
  const normalizedQuery = query
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!normalizedQuery) {
    return [];
  }

  const pairs = await loadBinancePairs(options);
  const matches: Array<{ pair: BinancePairEntry; score: number }> = [];

  for (const pair of pairs) {
    let score = 0;
    if (pair.canonicalSymbol === normalizedQuery || pair.binanceSymbol === normalizedQuery) {
      score = 100;
    } else if (pair.baseAsset === normalizedQuery) {
      score = 92;
    } else if (
      pair.canonicalSymbol.startsWith(normalizedQuery) ||
      pair.binanceSymbol.startsWith(normalizedQuery)
    ) {
      score = 80;
    } else if (pair.baseAsset.includes(normalizedQuery)) {
      score = 65;
    }

    if (score > 0) {
      matches.push({
        pair,
        score: pair.quoteAsset === "USDT" ? score + 1 : score,
      });
    }
  }

  matches.sort(
    (a, b) => b.score - a.score || a.pair.canonicalSymbol.localeCompare(b.pair.canonicalSymbol)
  );

  const deduped = new Map<string, LookupCandidateRaw>();
  for (const { pair, score } of matches) {
    if (deduped.has(pair.canonicalSymbol)) {
      continue;
    }
    deduped.set(pair.canonicalSymbol, {
      symbol: pair.canonicalSymbol,
      name: `${pair.baseAsset} / US Dollar`,
      assetClass: "crypto",
      baseCcy: pair.baseAsset,
      quoteCcy: "USD",
      exchange: "Binance",
      binanceSymbol: pair.binanceSymbol,
      yahooSymbol: `${pair.baseAsset}-USD`,
      source: "binance",
      confidence: Math.min(0.98, score / 105),
    });
    if (deduped.size >= 8) {
      break;
    }
  }

  return Array.from(deduped.values());
}

export function resetBinanceLookupCacheForTests(now?: () => number): void {
  exchangeInfoCache = new TtlMemoryCache<string, BinancePairEntry[]>(now);
}
