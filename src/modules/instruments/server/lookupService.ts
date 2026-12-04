import { getEnv } from "@/core/config/env";
import { ProviderUnavailableError } from "@/core/http/errors";
import { CircuitBreaker } from "@/modules/prices/resilience";
import type { AssetClass } from "@/modules/risk-calculator/engine";
import { lookupBinanceInstruments } from "../providers/binanceLookup";
import { defaultsFor, type LookupCandidateRaw } from "../providers/defaults";
import { lookupTwelveDataInstruments } from "../providers/twelvedataLookup";
import { lookupYahooInstruments } from "../providers/yahooLookup";
import type { InstrumentLookupResponse, LookupCandidate } from "../schemas";

const ASSET_PRIORITY: Record<AssetClass, number> = {
  forex: 1,
  metal: 2,
  crypto: 3,
  index: 4,
  energy: 5,
  stock: 6,
  etf: 7,
  commodity: 8,
};

export interface LookupProviderAdapter {
  name: string;
  breaker: CircuitBreaker;
  isEnabled: (ctx: { twelveDataKey?: string }) => boolean;
  search: (
    query: string,
    ctx: { fetchImpl?: typeof fetch; twelveDataKey?: string }
  ) => Promise<LookupCandidateRaw[]>;
}

const defaultLookupProviders: readonly LookupProviderAdapter[] = [
  {
    name: "yahoo",
    breaker: new CircuitBreaker({
      name: "lookup:yahoo",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
    }),
    isEnabled: () => true,
    search: (query, ctx) => lookupYahooInstruments(query, { fetchImpl: ctx.fetchImpl }),
  },
  {
    name: "binance",
    breaker: new CircuitBreaker({
      name: "lookup:binance",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
    }),
    isEnabled: () => true,
    search: (query, ctx) => lookupBinanceInstruments(query, { fetchImpl: ctx.fetchImpl }),
  },
  {
    name: "twelvedata",
    breaker: new CircuitBreaker({
      name: "lookup:twelvedata",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
    }),
    isEnabled: (ctx) => Boolean(ctx.twelveDataKey),
    search: (query, ctx) =>
      lookupTwelveDataInstruments(query, {
        fetchImpl: ctx.fetchImpl,
        apiKey: ctx.twelveDataKey,
      }),
  },
];

function computeRankScore(candidate: LookupCandidateRaw, upperQuery: string): number {
  const sym = candidate.symbol.toUpperCase();
  const yahoo = candidate.yahooSymbol?.toUpperCase() ?? "";
  const binance = candidate.binanceSymbol?.toUpperCase() ?? "";
  const name = candidate.name.toUpperCase();

  let matchTier = 10;
  if (sym === upperQuery || yahoo === upperQuery || binance === upperQuery) {
    matchTier = 100;
  } else if (sym.startsWith(upperQuery)) {
    matchTier = 70;
  } else if (sym.includes(upperQuery)) {
    matchTier = 45;
  } else if (name.includes(upperQuery)) {
    matchTier = 25;
  }

  const classBonus = 10 - ASSET_PRIORITY[candidate.assetClass];
  return matchTier + classBonus + candidate.confidence * 5;
}

function mergeCandidates(
  rawLists: readonly LookupCandidateRaw[],
  upperQuery: string
): LookupCandidate[] {
  const mergedMap = new Map<string, LookupCandidateRaw>();

  for (const raw of rawLists) {
    const key = raw.symbol.toUpperCase();
    const existing = mergedMap.get(key);
    if (!existing) {
      mergedMap.set(key, { ...raw, symbol: key });
      continue;
    }

    // Prefer Binance/Yahoo symbol links combined on a single clean candidate
    mergedMap.set(key, {
      ...existing,
      yahooSymbol: existing.yahooSymbol ?? raw.yahooSymbol,
      binanceSymbol: existing.binanceSymbol ?? raw.binanceSymbol,
      exchange: existing.exchange ?? raw.exchange,
      baseCcy: existing.baseCcy ?? raw.baseCcy,
      confidence: Math.min(1, Math.max(existing.confidence, raw.confidence) + 0.05),
    });
  }

  const ranked = Array.from(mergedMap.values()).sort(
    (a, b) =>
      computeRankScore(b, upperQuery) - computeRankScore(a, upperQuery) ||
      a.symbol.localeCompare(b.symbol)
  );

  return ranked.slice(0, 12).map((item) => ({
    symbol: item.symbol,
    name: item.name,
    assetClass: item.assetClass,
    ...(item.baseCcy ? { baseCcy: item.baseCcy } : {}),
    quoteCcy: item.quoteCcy,
    ...(item.exchange ? { exchange: item.exchange } : {}),
    ...(item.yahooSymbol ? { yahooSymbol: item.yahooSymbol } : {}),
    ...(item.binanceSymbol ? { binanceSymbol: item.binanceSymbol } : {}),
    source: item.source,
    proposedSpec: defaultsFor(item.assetClass, item.symbol, item.quoteCcy),
    confidence: Number(item.confidence.toFixed(2)),
    needsVerification: true,
  }));
}

export interface LookupInstrumentsOptions {
  fetchImpl?: typeof fetch;
  twelveDataKey?: string;
  providers?: readonly LookupProviderAdapter[];
}

export async function lookupInstrumentsOnline(
  rawQuery: string,
  options: LookupInstrumentsOptions = {}
): Promise<InstrumentLookupResponse> {
  const query = rawQuery.trim();
  const upperQuery = query.toUpperCase().replace(/\//g, "");
  const twelveDataKey =
    options.twelveDataKey !== undefined ? options.twelveDataKey : getEnv().TWELVEDATA_KEY;

  const providers = (options.providers ?? defaultLookupProviders).filter((p) =>
    p.isEnabled({ twelveDataKey })
  );

  const settled = await Promise.allSettled(
    providers.map((provider) =>
      provider.breaker.execute(() =>
        provider.search(query, {
          fetchImpl: options.fetchImpl,
          twelveDataKey,
        })
      )
    )
  );

  const rawCandidates: LookupCandidateRaw[] = [];
  const warnings: string[] = [];
  let succeededCount = 0;

  settled.forEach((outcome, index) => {
    const providerName = providers[index]?.name ?? "provider";
    if (outcome.status === "fulfilled") {
      succeededCount += 1;
      rawCandidates.push(...outcome.value);
    } else {
      const msg = outcome.reason instanceof Error ? outcome.reason.message : "Provider error";
      warnings.push(`${providerName}: ${msg}`);
    }
  });

  if (succeededCount === 0 && rawCandidates.length === 0) {
    throw new ProviderUnavailableError(
      "Online instrument lookup providers are unavailable right now. You can enter specs manually.",
      warnings.map((w) => ({ message: w }))
    );
  }

  return {
    query,
    candidates: mergeCandidates(rawCandidates, upperQuery),
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

export function resetLookupServiceForTests(): void {
  for (const provider of defaultLookupProviders) {
    provider.breaker.reset();
  }
}
