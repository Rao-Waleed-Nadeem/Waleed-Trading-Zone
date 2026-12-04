import type { CatalogInstrument } from "@/modules/instruments/types";

export const DEFAULT_BROKER_PROFILE_ID = "00000000-0000-4000-8000-000000000001";
export const DEFAULT_BROKER_PROFILE_NAME = "VebsonFX";
export const DEFAULT_BROKER_PROFILE_NOTES = "webtrading.vebsonfx.com";

export interface BrokerProfile {
  id: string;
  name: string;
  notes?: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InstrumentSpecOverride {
  id: string;
  brokerProfileId: string;
  instrumentId: string;
  symbol: string;
  contractSize?: number | null;
  pipSize?: number | null;
  digits?: number | null;
  volumeMin?: number | null;
  volumeStep?: number | null;
  volumeMax?: number | null;
  leverageCap?: number | null;
  symbolAlias?: string | null;
  verified: boolean;
  verifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EffectiveCatalogInstrument extends CatalogInstrument {
  symbolAlias?: string | null;
  hasOverride: boolean;
  brokerProfileId?: string | null;
}
