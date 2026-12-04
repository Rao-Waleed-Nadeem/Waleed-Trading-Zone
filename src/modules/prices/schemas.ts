import { z } from "zod";
import { ValidationError } from "@/core/http/errors";

const CURRENCY_CODE_PATTERN = /^[A-Z]{2,6}$/;
const SYMBOL_PATTERN = /^[A-Z0-9._-]{1,24}$/;

export const fxRatesResponseSchema = z.object({
  base: z.literal("USD"),
  rates: z.record(z.string().regex(CURRENCY_CODE_PATTERN), z.number().positive()),
  asOf: z.string(),
  source: z.string().min(1),
  providerDate: z.string().optional(),
  cached: z.boolean().optional(),
});

export type FxRatesResponse = z.infer<typeof fxRatesResponseSchema>;

export const pricesQuerySchema = z.object({
  symbols: z
    .string()
    .trim()
    .min(1, "At least one symbol is required")
    .max(240, "Too many symbols in query"),
});

export type PricesQuery = z.infer<typeof pricesQuerySchema>;

export const priceQuoteSchema = z.object({
  symbol: z.string().min(1),
  price: z.number().positive(),
  asOf: z.string(),
  source: z.string().min(1),
  providerSymbol: z.string().optional(),
  cached: z.boolean().optional(),
});

export type PriceQuote = z.infer<typeof priceQuoteSchema>;

export const priceSymbolErrorSchema = z.object({
  symbol: z.string().min(1),
  message: z.string().min(1),
});

export type PriceSymbolError = z.infer<typeof priceSymbolErrorSchema>;

export const pricesResponseSchema = z.object({
  prices: z.array(priceQuoteSchema),
  errors: z.array(priceSymbolErrorSchema).optional(),
  asOf: z.string(),
  source: z.string().min(1),
});

export type PricesResponse = z.infer<typeof pricesResponseSchema>;

export const MAX_PRICE_SYMBOLS_PER_REQUEST = 20;

export function parseSymbolsParam(raw: string): string[] {
  const seen = new Set<string>();
  const symbols: string[] = [];

  for (const part of raw.split(",")) {
    const normalized = part.trim().toUpperCase().replace(/\//g, "");
    if (!normalized) {
      continue;
    }
    if (!SYMBOL_PATTERN.test(normalized)) {
      throw new ValidationError(`Invalid symbol format: "${part.trim()}"`, [
        { path: "symbols", message: `Invalid symbol "${part.trim()}"` },
      ]);
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      symbols.push(normalized);
    }
  }

  if (symbols.length === 0) {
    throw new ValidationError("At least one valid symbol is required", [
      { path: "symbols", message: "At least one valid symbol is required" },
    ]);
  }

  if (symbols.length > MAX_PRICE_SYMBOLS_PER_REQUEST) {
    throw new ValidationError(
      `Maximum ${MAX_PRICE_SYMBOLS_PER_REQUEST} symbols allowed per request`,
      [
        {
          path: "symbols",
          message: `Maximum ${MAX_PRICE_SYMBOLS_PER_REQUEST} symbols allowed`,
        },
      ]
    );
  }

  return symbols;
}
