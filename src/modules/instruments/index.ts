import type { ModuleDescriptor } from "@/modules/types";
import {
  createInstrumentBodySchema,
  instrumentCatalogResponseSchema,
  instrumentLookupBodySchema,
  instrumentLookupResponseSchema,
  instrumentSingleResponseSchema,
  instrumentsListResponseSchema,
  instrumentsQuerySchema,
  updateInstrumentBodySchema,
} from "./schemas";

export { catalogStore } from "./client/catalogStore";
export { type LookupOnlineClientResult, searchInstrumentsOnline } from "./client/lookupClient";
export { defaultsFor } from "./providers/defaults";
export { InstrumentSearchIndex, searchInstruments } from "./search";
export { BUNDLED_SEED_INSTRUMENTS, SEED_CATALOG_VERSION } from "./seed";
export {
  assetClassSchema,
  catalogInstrumentSchema,
  createInstrumentBodySchema,
  instrumentCatalogResponseSchema,
  instrumentIdParamSchema,
  instrumentLookupBodySchema,
  instrumentLookupResponseSchema,
  instrumentSingleResponseSchema,
  instrumentSourceSchema,
  instrumentsListResponseSchema,
  instrumentsQuerySchema,
  lookupCandidateSchema,
  proposedInstrumentSpecSchema,
  updateInstrumentBodySchema,
} from "./schemas";
export type {
  CreateInstrumentBody,
  InstrumentLookupResponse,
  LookupCandidate,
  ProposedInstrumentSpec,
  UpdateInstrumentBody,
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
      auth: "optional",
      querySchema: instrumentsQuerySchema,
      responseSchema: instrumentsListResponseSchema,
    },
    {
      method: "POST",
      path: "/instruments",
      summary: "Save or upsert a custom/looked-up instrument",
      tags: ["Instruments"],
      auth: "user",
      bodySchema: createInstrumentBodySchema,
      responseSchema: instrumentSingleResponseSchema,
    },
    {
      method: "GET",
      path: "/instruments/catalog",
      summary: "Get full compact instrument catalog with ETag",
      tags: ["Instruments"],
      auth: "public",
      responseSchema: instrumentCatalogResponseSchema,
    },
    {
      method: "POST",
      path: "/instruments/lookup",
      summary: "Search external providers online and propose normalized specs",
      tags: ["Instruments"],
      auth: "public",
      bodySchema: instrumentLookupBodySchema,
      responseSchema: instrumentLookupResponseSchema,
    },
    {
      method: "PATCH",
      path: "/instruments/{id}",
      summary: "Edit instrument specs or mark verified",
      tags: ["Instruments"],
      auth: "user",
      bodySchema: updateInstrumentBodySchema,
      responseSchema: instrumentSingleResponseSchema,
    },
    {
      method: "DELETE",
      path: "/instruments/{id}",
      summary: "Soft-delete a user-added instrument",
      tags: ["Instruments"],
      auth: "user",
    },
  ],
};
