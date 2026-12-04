import type { ModuleDescriptor } from "@/modules/types";
import { fxRatesResponseSchema, pricesQuerySchema, pricesResponseSchema } from "./schemas";

export {
  fxRatesResponseSchema,
  parseSymbolsParam,
  priceQuoteSchema,
  pricesQuerySchema,
  pricesResponseSchema,
  priceSymbolErrorSchema,
} from "./schemas";
export type {
  FxRatesResponse,
  PriceQuote,
  PricesQuery,
  PricesResponse,
  PriceSymbolError,
} from "./schemas";

export const pricesModule: ModuleDescriptor = {
  id: "prices",
  name: "FX Rates & Live Prices",
  version: "1.0.0",
  enabled: true,
  routes: [
    {
      method: "GET",
      path: "/fx/rates",
      summary: "Get USD-based FX conversion rates (cached 60 s)",
      tags: ["Prices", "FX"],
      auth: "public",
      responseSchema: fxRatesResponseSchema,
    },
    {
      method: "GET",
      path: "/prices",
      summary: "Get latest prices for comma-separated symbols (cached 5 s)",
      tags: ["Prices"],
      auth: "public",
      querySchema: pricesQuerySchema,
      responseSchema: pricesResponseSchema,
    },
  ],
};
