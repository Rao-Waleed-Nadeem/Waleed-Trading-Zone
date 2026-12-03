import type { ModuleDescriptor } from "@/modules/types";
import {
  instrumentCatalogResponseSchema,
  instrumentsListResponseSchema,
  instrumentsQuerySchema,
} from "./schemas";

export { catalogStore } from "./client/catalogStore";
export { InstrumentSearchIndex, searchInstruments } from "./search";
export { BUNDLED_SEED_INSTRUMENTS, SEED_CATALOG_VERSION } from "./seed";
export {
  assetClassSchema,
  catalogInstrumentSchema,
  instrumentCatalogResponseSchema,
  instrumentSourceSchema,
  instrumentsListResponseSchema,
  instrumentsQuerySchema,
} from "./schemas";
export type {
  CatalogInstrument,
  InstrumentCatalogResponse,
  InstrumentSearchQuery,
  InstrumentSource,
} from "./types";

export const instrumentsModule: ModuleDescriptor = {
  id: "instruments",
  name: "Instruments",
  version: "1.0.0",
  enabled: true,
  routes: [
    {
      method: "GET",
      path: "/instruments",
      summary: "Search instrument catalog",
      tags: ["Instruments"],
      auth: "public",
      querySchema: instrumentsQuerySchema,
      responseSchema: instrumentsListResponseSchema,
    },
    {
      method: "GET",
      path: "/instruments/catalog",
      summary: "Get full compact instrument catalog with ETag",
      tags: ["Instruments"],
      auth: "public",
      responseSchema: instrumentCatalogResponseSchema,
    },
  ],
};
