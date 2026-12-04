import { z } from "zod";
import { fetchWithTimeoutAndRetry, UpstreamHttpError } from "../resilience";
import type { PriceQuote } from "../schemas";
import { ProviderSymbolNotFoundError } from "./errors";

const yahooChartSchema = z.object({
  chart: z.object({
    result: z
      .array(
        z.object({
          meta: z.object({
            regularMarketPrice: z.number().positive().optional(),
            chartPreviousClose: z.number().positive().optional(),
            regularMarketTime: z.number().optional(),
          }),
        })
      )
      .nullable(),
    error: z
      .object({
        code: z.string().optional(),
        description: z.string().optional(),
      })
      .nullable()
      .optional(),
  }),
});

export interface PriceProviderFetchOptions {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
}

export async function fetchYahooPrice(
  canonicalSymbol: string,
  yahooSymbol: string,
  options: PriceProviderFetchOptions = {}
): Promise<Omit<PriceQuote, "cached">> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    yahooSymbol
  )}?interval=1m&range=1d`;

  let response: Response;
  try {
    response = await fetchWithTimeoutAndRetry(
      url,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; WaleedTradingZone/1.0)",
        },
        cache: "no-store",
      },
      {
        provider: "yahoo",
        timeoutMs: options.timeoutMs ?? 4_000,
        retries: 1,
        fetchImpl: options.fetchImpl,
      }
    );
  } catch (error) {
    if (error instanceof UpstreamHttpError && error.status === 404) {
      throw new ProviderSymbolNotFoundError("yahoo", yahooSymbol);
    }
    throw error;
  }

  const json: unknown = await response.json();
  const parsed = yahooChartSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`Yahoo returned an unexpected payload for ${yahooSymbol}`);
  }

  const chartError = parsed.data.chart.error;
  if (chartError) {
    if (chartError.code === "Not Found") {
      throw new ProviderSymbolNotFoundError("yahoo", yahooSymbol, chartError.description);
    }
    throw new Error(chartError.description ?? `Yahoo chart error: ${chartError.code ?? "unknown"}`);
  }

  const meta = parsed.data.chart.result?.[0]?.meta;
  const price = meta?.regularMarketPrice;
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) {
    throw new ProviderSymbolNotFoundError(
      "yahoo",
      yahooSymbol,
      `No regularMarketPrice available for ${yahooSymbol}`
    );
  }

  const marketTimeSec = meta?.regularMarketTime;
  const asOf =
    typeof marketTimeSec === "number" && Number.isFinite(marketTimeSec) && marketTimeSec > 0
      ? new Date(marketTimeSec * 1_000).toISOString()
      : (options.now ?? (() => new Date()))().toISOString();

  return {
    symbol: canonicalSymbol,
    price,
    asOf,
    source: "yahoo",
    providerSymbol: yahooSymbol,
  };
}
