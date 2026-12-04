import { z } from "zod";
import { fetchWithTimeoutAndRetry } from "../resilience";
import type { FxRatesResponse } from "../schemas";
import type { FxProviderOptions } from "./frankfurter";

const OPEN_ER_API_URL = "https://open.er-api.com/v6/latest/USD";
const CURRENCY_CODE_PATTERN = /^[A-Z]{2,6}$/;

const openErApiResponseSchema = z.object({
  result: z.literal("success"),
  base_code: z.string(),
  time_last_update_utc: z.string().optional(),
  rates: z.record(z.string(), z.number().positive()),
});

export async function fetchOpenErApiUsdRates(
  options: FxProviderOptions = {}
): Promise<Omit<FxRatesResponse, "cached">> {
  const response = await fetchWithTimeoutAndRetry(
    OPEN_ER_API_URL,
    {
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
    },
    {
      provider: "open-er-api",
      timeoutMs: options.timeoutMs ?? 4_000,
      retries: 1,
      fetchImpl: options.fetchImpl,
    }
  );

  const json: unknown = await response.json();
  const parsed = openErApiResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error("Open ER API returned an unexpected FX payload");
  }

  const normalizedRates: Record<string, number> = { USD: 1 };
  for (const [currency, rate] of Object.entries(parsed.data.rates)) {
    const code = currency.trim().toUpperCase();
    if (CURRENCY_CODE_PATTERN.test(code) && Number.isFinite(rate) && rate > 0) {
      normalizedRates[code] = rate;
    }
  }

  if (Object.keys(normalizedRates).length <= 1) {
    throw new Error("Open ER API returned no usable FX rates");
  }

  const nowDate = (options.now ?? (() => new Date()))();
  return {
    base: "USD",
    rates: normalizedRates,
    asOf: nowDate.toISOString(),
    providerDate: parsed.data.time_last_update_utc,
    source: "open-er-api",
  };
}
