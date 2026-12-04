import type { CatalogInstrument } from "@/modules/instruments/types";
import {
  DEFAULT_BROKER_PROFILE_ID,
  type EffectiveCatalogInstrument,
  type InstrumentSpecOverride,
} from "./types";

const OVERRIDE_SPEC_KEYS = [
  "contractSize",
  "pipSize",
  "digits",
  "volumeMin",
  "volumeStep",
  "volumeMax",
  "leverageCap",
] as const;

export function hasCustomSpecOverrides(
  override: InstrumentSpecOverride | null | undefined
): boolean {
  if (!override) return false;
  if (override.symbolAlias && override.symbolAlias.trim().length > 0) {
    return true;
  }
  return OVERRIDE_SPEC_KEYS.some((key) => override[key] !== null && override[key] !== undefined);
}

/**
 * Pure effective-spec resolution: `override ?? instrument`.
 *
 * The default profile inherits `baseInstrument.verified` (standard-verified
 * catalog defaults stay verified until a user explicitly marks them unverified
 * or overrides them), whereas secondary custom broker profiles start unverified
 * when no override exists yet so per-broker specs remain independent.
 */
export function resolveEffectiveInstrument(
  baseInstrument: CatalogInstrument,
  override: InstrumentSpecOverride | null | undefined,
  activeProfileId?: string | null,
  activeProfileIsDefault?: boolean
): EffectiveCatalogInstrument {
  if (!activeProfileId) {
    return {
      ...baseInstrument,
      symbolAlias: null,
      hasOverride: false,
      brokerProfileId: null,
    };
  }

  if (!override) {
    const inheritCatalogVerified =
      activeProfileId === DEFAULT_BROKER_PROFILE_ID || Boolean(activeProfileIsDefault);
    return {
      ...baseInstrument,
      verified: inheritCatalogVerified ? Boolean(baseInstrument.verified) : false,
      symbolAlias: null,
      hasOverride: false,
      brokerProfileId: activeProfileId,
    };
  }

  const volumeMin = override.volumeMin ?? baseInstrument.volumeMin;
  const rawVolumeMax = override.volumeMax ?? baseInstrument.volumeMax;
  const volumeMax = Math.max(volumeMin, rawVolumeMax);

  return {
    ...baseInstrument,
    contractSize: override.contractSize ?? baseInstrument.contractSize,
    pipSize: override.pipSize ?? baseInstrument.pipSize,
    digits: override.digits ?? baseInstrument.digits,
    volumeMin,
    volumeStep: override.volumeStep ?? baseInstrument.volumeStep,
    volumeMax,
    ...(override.leverageCap !== undefined
      ? override.leverageCap !== null
        ? { leverageCap: override.leverageCap }
        : baseInstrument.leverageCap !== undefined
          ? { leverageCap: baseInstrument.leverageCap }
          : {}
      : baseInstrument.leverageCap !== undefined
        ? { leverageCap: baseInstrument.leverageCap }
        : {}),
    symbolAlias: override.symbolAlias ?? null,
    verified: Boolean(override.verified),
    hasOverride: hasCustomSpecOverrides(override),
    brokerProfileId: override.brokerProfileId,
  };
}
