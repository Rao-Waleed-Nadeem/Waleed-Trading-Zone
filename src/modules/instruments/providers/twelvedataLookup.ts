import { z } from "zod";
import { fetchWithTimeoutAndRetry } from "@/modules/prices/resilience";
import type { AssetClass } from "@/modules/risk-calculator/engine";
import type { LookupCandidateRaw } from "./defaults";
import type { LookupProviderOptions } from "./yahooLookup";

const twelveDataSearchSchema = z.object({
  data: z
    .array(
      z.object({
        symbol: z.string().min(1),
        instrument_name: z.string().optional(),
        exchange: z.string().optional(),
        instrument_type: z.string().optional(),
        currency: z.string().optional(),
      })
    )
    .optional(),
});

function mapTwelveDataAssetClass(rawType?: string): AssetClass {
  const upper = (rawType ?? "").toUpperCase();
  if (upper.includes("FOREX") || upper.includes("CURRENCY")) return "forex";
  if (upper.includes("CRYPTO") || upper.includes("DIGITAL")) return "crypto";
  if (upper.includes("ETF")) return "etf";
  if (upper.includes("INDEX")) return "index";
  if (upper.includes("METAL")) return "metal";
  if (upper.includes("COMMODITY")) return "commodity";
  return "stock";
}

export interface TwelveDataLookupOptions extends LookupProviderOptions {
  apiKey?: string;
}

export async function lookupTwelveDataInstruments(
  query: string,
  options: TwelveDataLookupOptions = {}
): Promise<LookupCandidateRaw[]> {
  const apiKey = options.apiKey;
  if (!apiKey) {
    return [];
  }

  const normalizedQuery = query.trim().toUpperCase().replace(/\//g, "");
  const url = `https://api.twelvedata.com/symbol_search?symbol=${encodeURIComponent(
    query.trim()
  )}&apikey=${encodeURIComponent(apiKey)}`;

  const response = await fetchWithTimeoutAndRetry(
    url,
    {
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
    {
      provider: "twelvedata-lookup",
      timeoutMs: options.timeoutMs ?? 4_000,
      retries: 1,
      fetchImpl: options.fetchImpl,
    }
  );

  const json: unknown = await response.json();
  const parsed = twelveDataSearchSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error("Twelve Data symbol_search returned unexpected payload");
  }

  const out: LookupCandidateRaw[] = [];
  for (const row of (parsed.data.data ?? []).slice(0, 8)) {
    const assetClass = mapTwelveDataAssetClass(row.instrument_type);
    const canonical = row.symbol.trim().toUpperCase().replace(/\//g, "");
    const parts = row.symbol.split("/");
    const baseCcy = parts.length === 2 ? parts[0]?.trim().toUpperCase() : undefined;
    const quoteCcy =
      parts.length === 2 && parts[1]
        ? parts[1].trim().toUpperCase()
        : row.currency?.trim().toUpperCase() || "USD";

    out.push({
      symbol: canonical,
      name: row.instrument_name?.trim() || row.symbol,
      assetClass,
      ...(baseCcy ? { baseCcy } : {}),
      quoteCcy,
      exchange: row.exchange,
      source: "twelvedata",
      confidence: canonical === normalizedQuery ? 0.9 : 0.72,
    });
  }

  return out;
}
