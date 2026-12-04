import { z } from "zod";
import { fetchWithTimeoutAndRetry } from "@/modules/prices/resilience";
import type { AssetClass } from "@/modules/risk-calculator/engine";
import type { LookupCandidateRaw } from "./defaults";

const yahooQuoteRowSchema = z.object({
  symbol: z.string().min(1),
  shortname: z.string().optional(),
  longname: z.string().optional(),
  quoteType: z.string().optional(),
  exchange: z.string().optional(),
  exchDisp: z.string().optional(),
  currency: z.string().optional(),
});

const yahooSearchResponseSchema = z.object({
  quotes: z.array(yahooQuoteRowSchema).optional(),
});

const US_EXCHANGES = new Set(["NMS", "NYQ", "NGM", "ASE", "PCX", "BTS", "NAS", "NYSE", "NASDAQ"]);
const EU_EXCHANGES = new Set(["GER", "FRA", "PAR", "AMS", "BRU", "MIL", "MCE"]);

function inferExchangeCurrency(exchange?: string): string {
  if (!exchange) return "USD";
  const upper = exchange.trim().toUpperCase();
  if (US_EXCHANGES.has(upper)) return "USD";
  if (upper === "LSE" || upper === "IOB") return "GBP";
  if (EU_EXCHANGES.has(upper)) return "EUR";
  if (upper === "TYO" || upper === "JPX") return "JPY";
  if (upper === "TOR" || upper === "CNQ") return "CAD";
  if (upper === "ASX") return "AUD";
  if (upper === "KSC" || upper === "KOE") return "KRW";
  if (upper === "NSI" || upper === "BSE") return "INR";
  return "USD";
}

function classifyYahooFuture(symbol: string, name: string): AssetClass {
  const haystack = `${symbol} ${name}`.toUpperCase();
  if (
    symbol.startsWith("GC=") ||
    symbol.startsWith("SI=") ||
    symbol.startsWith("PL=") ||
    symbol.startsWith("PA=") ||
    haystack.includes("GOLD") ||
    haystack.includes("SILVER") ||
    haystack.includes("PLATINUM") ||
    haystack.includes("PALLADIUM")
  ) {
    return "metal";
  }
  if (
    symbol.startsWith("CL=") ||
    symbol.startsWith("BZ=") ||
    symbol.startsWith("NG=") ||
    haystack.includes("OIL") ||
    haystack.includes("GAS")
  ) {
    return "energy";
  }
  return "commodity";
}

function normalizeForexPairFromName(name: string): { baseCcy: string; quoteCcy: string } | null {
  const match = name.toUpperCase().match(/\b([A-Z]{3})\s*\/\s*([A-Z]{3})\b/);
  if (!match?.[1] || !match[2]) return null;
  return { baseCcy: match[1], quoteCcy: match[2] };
}

export function normalizeYahooSearchQuote(
  row: z.infer<typeof yahooQuoteRowSchema>,
  normalizedQuery: string
): LookupCandidateRaw | null {
  const rawSym = row.symbol.trim().toUpperCase();
  const quoteType = (row.quoteType ?? "").toUpperCase();
  const displayName = (row.shortname ?? row.longname ?? rawSym).trim();

  if (quoteType === "CURRENCY" || rawSym.endsWith("=X")) {
    const bare = rawSym.replace(/=X$/, "");
    const fromName = normalizeForexPairFromName(displayName);
    let baseCcy: string;
    let quoteCcy: string;
    let canonicalSymbol: string;

    if (fromName) {
      baseCcy = fromName.baseCcy;
      quoteCcy = fromName.quoteCcy;
      canonicalSymbol = `${baseCcy}${quoteCcy}`;
    } else if (/^[A-Z]{6}$/.test(bare)) {
      baseCcy = bare.slice(0, 3);
      quoteCcy = bare.slice(3, 6);
      canonicalSymbol = bare;
    } else if (/^[A-Z]{3}$/.test(bare)) {
      baseCcy = "USD";
      quoteCcy = bare;
      canonicalSymbol = `USD${bare}`;
    } else {
      return null;
    }

    return {
      symbol: canonicalSymbol,
      name: `${baseCcy}/${quoteCcy}`,
      assetClass: "forex",
      baseCcy,
      quoteCcy,
      exchange: row.exchDisp ?? row.exchange,
      yahooSymbol: rawSym,
      source: "yahoo",
      confidence: canonicalSymbol === normalizedQuery ? 0.95 : 0.78,
    };
  }

  if (quoteType === "CRYPTOCURRENCY") {
    const dashMatch = rawSym.match(/^([A-Z0-9]{2,10})-([A-Z]{3,5})$/);
    const baseCcy = dashMatch?.[1] ?? rawSym.replace(/USD$/, "");
    const quoteCcy = dashMatch?.[2] ?? row.currency?.toUpperCase() ?? "USD";
    const canonicalSymbol = `${baseCcy}${quoteCcy === "USDT" ? "USD" : quoteCcy}`;

    return {
      symbol: canonicalSymbol,
      name: displayName,
      assetClass: "crypto",
      baseCcy,
      quoteCcy,
      exchange: row.exchDisp ?? row.exchange ?? "Crypto",
      yahooSymbol: rawSym,
      source: "yahoo",
      confidence: canonicalSymbol === normalizedQuery ? 0.92 : 0.76,
    };
  }

  let assetClass: AssetClass;
  if (quoteType === "EQUITY") {
    assetClass = "stock";
  } else if (quoteType === "ETF") {
    assetClass = "etf";
  } else if (quoteType === "INDEX") {
    assetClass = "index";
  } else if (quoteType === "FUTURE") {
    assetClass = classifyYahooFuture(rawSym, displayName);
  } else {
    return null;
  }

  const canonicalSymbol = rawSym.replace(/^\^/, "");
  const quoteCcy = row.currency?.trim().toUpperCase() || inferExchangeCurrency(row.exchange);

  return {
    symbol: canonicalSymbol,
    name: displayName,
    assetClass,
    quoteCcy,
    exchange: row.exchDisp ?? row.exchange,
    yahooSymbol: rawSym,
    source: "yahoo",
    confidence: canonicalSymbol === normalizedQuery ? 0.96 : 0.8,
  };
}

function buildYahooSearchQueries(normalizedQuery: string): string[] {
  const queries = [normalizedQuery];
  // Queries like "SOLUSD" on Yahoo search often match better as "SOL-USD"
  if (/^[A-Z0-9]{2,8}USD$/.test(normalizedQuery) && normalizedQuery.length >= 5) {
    const base = normalizedQuery.slice(0, -3);
    queries.push(`${base}-USD`);
  }
  return queries;
}

export interface LookupProviderOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function lookupYahooInstruments(
  query: string,
  options: LookupProviderOptions = {}
): Promise<LookupCandidateRaw[]> {
  const normalizedQuery = query.trim().toUpperCase().replace(/\//g, "");
  const queries = buildYahooSearchQueries(normalizedQuery);
  const results: LookupCandidateRaw[] = [];
  const seen = new Set<string>();

  for (const q of queries) {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      q
    )}&quotesCount=10&newsCount=0`;

    const response = await fetchWithTimeoutAndRetry(
      url,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; WaleedTradingZone/1.0)",
        },
        cache: "no-store",
      },
      {
        provider: "yahoo-lookup",
        timeoutMs: options.timeoutMs ?? 4_000,
        retries: 1,
        fetchImpl: options.fetchImpl,
      }
    );

    const json: unknown = await response.json();
    const parsed = yahooSearchResponseSchema.safeParse(json);
    if (!parsed.success) {
      throw new Error("Yahoo search returned an unexpected payload");
    }

    for (const row of parsed.data.quotes ?? []) {
      const normalized = normalizeYahooSearchQuote(row, normalizedQuery);
      if (!normalized || seen.has(`${normalized.symbol}:${normalized.yahooSymbol ?? ""}`)) {
        continue;
      }
      seen.add(`${normalized.symbol}:${normalized.yahooSymbol ?? ""}`);
      results.push(normalized);
    }

    if (results.some((item) => item.symbol === normalizedQuery)) {
      break;
    }
  }

  return results;
}
