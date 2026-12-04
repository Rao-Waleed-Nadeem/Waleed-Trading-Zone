import { describe, expect, it } from "vitest";
import type { CatalogInstrument } from "@/modules/instruments/types";
import { BUNDLED_SEED_INSTRUMENTS } from "@/modules/instruments/seed";
import { calculateRisk, createFxLookup } from "@/modules/risk-calculator/engine";
import { hasCustomSpecOverrides, resolveEffectiveInstrument } from "./resolveSpec";
import { DEFAULT_BROKER_PROFILE_ID, type InstrumentSpecOverride } from "./types";

const XAUUSD_BASE: CatalogInstrument = BUNDLED_SEED_INSTRUMENTS.find(
  (inst) => inst.symbol === "XAUUSD"
)!;

describe("resolveEffectiveInstrument", () => {
  it("falls back to base instrument when no profile is active", () => {
    const resolved = resolveEffectiveInstrument(XAUUSD_BASE, null, null);
    expect(resolved.contractSize).toBe(XAUUSD_BASE.contractSize);
    expect(resolved.pipSize).toBe(XAUUSD_BASE.pipSize);
    expect(resolved.verified).toBe(XAUUSD_BASE.verified);
    expect(resolved.hasOverride).toBe(false);
    expect(resolved.brokerProfileId).toBeNull();
  });

  it("inherits base verified state on default profile and marks secondary profiles unverified without override", () => {
    const verifiedBase: CatalogInstrument = { ...XAUUSD_BASE, verified: true };
    const defaultResolved = resolveEffectiveInstrument(
      verifiedBase,
      null,
      DEFAULT_BROKER_PROFILE_ID
    );
    expect(defaultResolved.verified).toBe(true);
    expect(defaultResolved.brokerProfileId).toBe(DEFAULT_BROKER_PROFILE_ID);

    const defaultByFlag = resolveEffectiveInstrument(
      verifiedBase,
      null,
      "22222222-2222-4000-8000-222222222222",
      true
    );
    expect(defaultByFlag.verified).toBe(true);

    const secondaryResolved = resolveEffectiveInstrument(verifiedBase, null, "profile-b", false);
    expect(secondaryResolved.verified).toBe(false);
    expect(secondaryResolved.hasOverride).toBe(false);
    expect(secondaryResolved.brokerProfileId).toBe("profile-b");
  });

  it("applies override fields (`override ?? instrument`) and changes lot sizing across profiles", () => {
    const profileAId = "00000000-0000-4000-8000-000000000001";
    const profileBId = "00000000-0000-4000-8000-000000000002";

    const vebsonOverride: InstrumentSpecOverride = {
      id: "10000000-0000-4000-8000-000000000001",
      brokerProfileId: profileAId,
      instrumentId: XAUUSD_BASE.id ?? "seed:XAUUSD",
      symbol: "XAUUSD",
      contractSize: 100,
      pipSize: 0.01,
      verified: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const miniContractOverride: InstrumentSpecOverride = {
      id: "10000000-0000-4000-8000-000000000002",
      brokerProfileId: profileBId,
      instrumentId: XAUUSD_BASE.id ?? "seed:XAUUSD",
      symbol: "XAUUSD",
      contractSize: 10,
      pipSize: 0.01,
      symbolAlias: "GOLD.m",
      verified: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const fx = createFxLookup({ USD: 1 });

    const effectiveA = resolveEffectiveInstrument(XAUUSD_BASE, vebsonOverride, profileAId);
    const effectiveB = resolveEffectiveInstrument(XAUUSD_BASE, miniContractOverride, profileBId);

    expect(effectiveA.verified).toBe(true);
    expect(effectiveB.verified).toBe(false);
    expect(effectiveB.symbolAlias).toBe("GOLD.m");
    expect(hasCustomSpecOverrides(miniContractOverride)).toBe(true);

    const riskA = calculateRisk({
      accountCcy: "USD",
      balance: 10_000,
      leverage: 100,
      riskMode: "amount",
      riskValue: 100,
      entry: 2600,
      sl: 2590,
      tp: 2620,
      instrument: effectiveA,
      fx,
    });

    const riskB = calculateRisk({
      accountCcy: "USD",
      balance: 10_000,
      leverage: 100,
      riskMode: "amount",
      riskValue: 100,
      entry: 2600,
      sl: 2590,
      tp: 2620,
      instrument: effectiveB,
      fx,
    });

    expect(riskA.ok).toBe(true);
    expect(riskB.ok).toBe(true);
    if (riskA.ok && riskB.ok) {
      // Standard 100 oz lot -> $10 SL move => 0.10 lots for $100 risk
      expect(riskA.data.lots).toBe(0.1);
      // Mini 10 oz lot -> $10 SL move => 1.00 lot for $100 risk
      expect(riskB.data.lots).toBe(1);
    }
  });
});
