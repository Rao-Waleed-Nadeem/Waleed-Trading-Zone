import { NotFoundError, ValidationError } from "@/core/http/errors";
import { withHandler } from "@/core/http/withHandler";
import { BUNDLED_SEED_INSTRUMENTS } from "@/modules/instruments/seed";
import { getUsdFxRates } from "@/modules/prices/server/fxService";
import {
  calculateRisk,
  createFxLookup,
  type Instrument,
  resolveFxCurrency,
} from "@/modules/risk-calculator/engine";
import { calculateRiskBodySchema } from "../schemas";

function resolveInstrumentSpec(
  input: { symbol: string } | (Omit<Instrument, "name"> & { name?: string })
): Instrument {
  if ("contractSize" in input) {
    return {
      ...input,
      name: input.name ?? input.symbol,
    };
  }

  const seed = BUNDLED_SEED_INSTRUMENTS.find(
    (item) => item.symbol.toUpperCase() === input.symbol.trim().toUpperCase()
  );
  if (!seed) {
    throw new NotFoundError(
      `Instrument ${input.symbol} not found in seed catalog; provide inline instrument specs`
    );
  }
  return seed;
}

export const dynamic = "force-dynamic";

export const POST = withHandler(
  {
    auth: "public",
    bodySchema: calculateRiskBodySchema,
    rateLimit: { limit: 120, windowMs: 60_000, keyPrefix: "risk:calculate" },
  },
  async ({ body }) => {
    const instrument = resolveInstrumentSpec(body.instrument);
    const quoteFxCcy = resolveFxCurrency(instrument.quoteCcy);
    const accountFxCcy = resolveFxCurrency(body.accountCcy);

    let rates: Record<string, number> = {
      USD: 1,
      ...(body.fxRates ?? {}),
    };
    let fxAgeMs = body.fxAgeMs;

    if (quoteFxCcy !== accountFxCcy && (!rates[quoteFxCcy] || !rates[accountFxCcy])) {
      const serverRates = await getUsdFxRates();
      rates = {
        ...serverRates.rates,
        ...rates,
        USD: 1,
      };
      if (fxAgeMs === undefined) {
        fxAgeMs = Math.max(0, Date.now() - Date.parse(serverRates.asOf));
      }
    }

    const result = calculateRisk({
      accountCcy: body.accountCcy,
      balance: body.balance,
      leverage: body.leverage,
      riskMode: body.riskMode,
      riskValue: body.riskValue,
      entry: body.entry,
      sl: body.sl,
      tp: body.tp,
      instrument,
      fx: createFxLookup(rates),
      fxAgeMs,
      highRiskPercentThreshold: body.highRiskPercentThreshold,
    });

    if (!result.ok) {
      throw new ValidationError(result.error.message, [
        {
          path: result.error.field,
          code: result.error.code,
          message: result.error.message,
        },
      ]);
    }

    return result.data;
  }
);
