import type { ModuleDescriptor } from "@/modules/types";
import {
  brokerProfileSingleResponseSchema,
  brokerProfilesListResponseSchema,
  createBrokerProfileBodySchema,
  instrumentOverrideQuerySchema,
  instrumentOverrideResponseSchema,
  updateBrokerProfileBodySchema,
  updateBrokerProfileQuerySchema,
  upsertInstrumentOverrideBodySchema,
} from "./schemas";

export { hasCustomSpecOverrides, resolveEffectiveInstrument } from "./resolveSpec";
export {
  brokerProfileIdSchema,
  brokerProfileSchema,
  brokerProfileSingleResponseSchema,
  brokerProfilesListResponseSchema,
  createBrokerProfileBodySchema,
  instrumentOverrideQuerySchema,
  instrumentOverrideResponseSchema,
  instrumentOverrideSchema,
  instrumentOverrideTargetParamSchema,
  updateBrokerProfileBodySchema,
  updateBrokerProfileQuerySchema,
  upsertInstrumentOverrideBodySchema,
} from "./schemas";
export type {
  CreateBrokerProfileBody,
  UpdateBrokerProfileBody,
  UpsertInstrumentOverrideBody,
} from "./schemas";
export {
  type BrokerProfile,
  DEFAULT_BROKER_PROFILE_ID,
  DEFAULT_BROKER_PROFILE_NAME,
  DEFAULT_BROKER_PROFILE_NOTES,
  type EffectiveCatalogInstrument,
  type InstrumentSpecOverride,
} from "./types";

export const brokerProfilesModule: ModuleDescriptor = {
  id: "broker-profiles",
  name: "Broker Profiles & Spec Verification",
  version: "1.0.0",
  enabled: true,
  routes: [
    {
      method: "GET",
      path: "/broker-profiles",
      summary: "List user broker profiles and per-profile instrument spec overrides",
      tags: ["Broker Profiles"],
      auth: "user",
      responseSchema: brokerProfilesListResponseSchema,
    },
    {
      method: "POST",
      path: "/broker-profiles",
      summary: "Create a new broker profile",
      tags: ["Broker Profiles"],
      auth: "user",
      bodySchema: createBrokerProfileBodySchema,
      responseSchema: brokerProfileSingleResponseSchema,
    },
    {
      method: "PATCH",
      path: "/broker-profiles",
      summary: "Update a broker profile name, notes, or default flag",
      tags: ["Broker Profiles"],
      auth: "user",
      querySchema: updateBrokerProfileQuerySchema,
      bodySchema: updateBrokerProfileBodySchema,
      responseSchema: brokerProfileSingleResponseSchema,
    },
    {
      method: "PUT",
      path: "/instruments/{id}/override",
      summary:
        "Upsert per-broker-profile instrument contract/pip/lot overrides and verification status",
      tags: ["Broker Profiles", "Instruments"],
      auth: "user",
      querySchema: instrumentOverrideQuerySchema,
      bodySchema: upsertInstrumentOverrideBodySchema,
      responseSchema: instrumentOverrideResponseSchema,
    },
    {
      method: "DELETE",
      path: "/instruments/{id}/override",
      summary: "Clear per-broker-profile instrument spec overrides",
      tags: ["Broker Profiles", "Instruments"],
      auth: "user",
      querySchema: instrumentOverrideQuerySchema,
    },
  ],
  navItems: [
    {
      id: "specs",
      label: "Verify Specs",
      href: "/specs",
      order: 3,
    },
  ],
};
