import { z } from "zod";
import { fetchWithTimeoutAndRetry } from "../resilience";
import type { FxRatesResponse } from "../schemas";

const FRANKFURTER_URL = "https://api.frankfurter.app/latest?base=USD";
const CURRENCY_CODE_PATTERN = /^[A-Z]{2,6}$/;

const frankfurterResponseSchema = z.object({
  amount: z.number(),
  base: z.string(),
  date: z.string().min(1),
  rates: z.record(z.string(), z.number().positive()),
});

export interface FxProviderOptions {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
}

export async function fetchFrankfurterUsdRates(
  options: FxProviderOptions = {}
): Promise<Omit<FxRatesResponse, "cached">> {
  const response = await fetchWithTimeoutAndRetry(
    FRANKFURTER_URL,
    {
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
    },
    {
      provider: "frankfurter",
      timeoutMs: options.timeoutMs ?? 4_000,
      retries: 1,
      fetchImpl: options.fetchImpl,
    }
  );

  const json: unknown = await response.json();
  const parsed = frankfurterResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error("Frankfurter returned an unexpected FX payload");
  }

  const normalizedRates: Record<string, number> = { USD: 1 };
  for (const [currency, rate] of Object.entries(parsed.data.rates)) {
    const code = currency.trim().toUpperCase();
    if (CURRENCY_CODE_PATTERN.test(code) && Number.isFinite(rate) && rate > 0) {
      normalizedRates[code] = rate;
    }
  }

  if (Object.keys(normalizedRates).length <= 1) {
    throw new Error("Frankfurter returned no usable FX rates");
  }

  const nowDate = (options.now ?? (() => new Date()))();
  return {
    base: "USD",
    rates: normalizedRates,
    asOf: nowDate.toISOString(),
    providerDate: parsed.data.date,
    source: "frankfurter",
  };
}
