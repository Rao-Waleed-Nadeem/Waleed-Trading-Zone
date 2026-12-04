import type { WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import { getLocalDbAsync } from "@/core/storage/localDbAsync";
import {
  type BrokerProfile,
  DEFAULT_BROKER_PROFILE_ID,
  DEFAULT_BROKER_PROFILE_NAME,
  DEFAULT_BROKER_PROFILE_NOTES,
  type InstrumentSpecOverride,
} from "../types";

const KV_ACTIVE_PROFILE_KEY = "brokerProfiles:activeId";

export const DEFAULT_LOCAL_BROKER_PROFILE: BrokerProfile = {
  id: DEFAULT_BROKER_PROFILE_ID,
  name: DEFAULT_BROKER_PROFILE_NAME,
  notes: DEFAULT_BROKER_PROFILE_NOTES,
  isDefault: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

export interface BrokerProfilesStoreState {
  profiles: readonly BrokerProfile[];
  overrides: readonly InstrumentSpecOverride[];
  overrideMap: ReadonlyMap<string, InstrumentSpecOverride>;
  activeProfileId: string;
  hydratedFromDb: boolean;
  isSyncing: boolean;
  syncError: string | null;
}

export interface UpsertLocalOverrideInput {
  contractSize?: number | null;
  pipSize?: number | null;
  digits?: number | null;
  volumeMin?: number | null;
  volumeStep?: number | null;
  volumeMax?: number | null;
  leverageCap?: number | null;
  symbolAlias?: string | null;
  verified?: boolean;
}

export function makeOverrideKey(profileId: string, symbol: string): string {
  return `${profileId}::${symbol.trim().toUpperCase()}`;
}

function buildOverrideMap(
  overrides: readonly InstrumentSpecOverride[]
): ReadonlyMap<string, InstrumentSpecOverride> {
  const map = new Map<string, InstrumentSpecOverride>();
  for (const item of overrides) {
    map.set(makeOverrideKey(item.brokerProfileId, item.symbol), item);
  }
  return map;
}

function sortProfiles(list: readonly BrokerProfile[]): BrokerProfile[] {
  return [...list].sort((a, b) => {
    if (a.isDefault !== b.isDefault) {
      return a.isDefault ? -1 : 1;
    }
    return Date.parse(a.createdAt) - Date.parse(b.createdAt);
  });
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const INITIAL_STATE: BrokerProfilesStoreState = {
  profiles: [DEFAULT_LOCAL_BROKER_PROFILE],
  overrides: [],
  overrideMap: new Map(),
  activeProfileId: DEFAULT_LOCAL_BROKER_PROFILE.id,
  hydratedFromDb: false,
  isSyncing: false,
  syncError: null,
};

export function selectActiveBrokerProfile(state: BrokerProfilesStoreState): BrokerProfile {
  return (
    state.profiles.find((p) => p.id === state.activeProfileId) ??
    state.profiles.find((p) => p.isDefault) ??
    state.profiles[0] ??
    DEFAULT_LOCAL_BROKER_PROFILE
  );
}

export class BrokerProfilesClientStore {
  private state: BrokerProfilesStoreState = { ...INITIAL_STATE };
  private readonly listeners = new Set<() => void>();
  private hydratePromise: Promise<BrokerProfilesStoreState> | null = null;
  private activeDirty = false;
  private dirtyProfileIds = new Set<string>();
  private dirtyOverrideKeys = new Set<string>();

  getSnapshot = (): BrokerProfilesStoreState => this.state;

  getActiveProfile = (): BrokerProfile => selectActiveBrokerProfile(this.state);

  getOverrideForSymbol = (
    symbol: string,
    profileId?: string | null
  ): InstrumentSpecOverride | null => {
    const targetProfileId = profileId ?? selectActiveBrokerProfile(this.state).id;
    return this.state.overrideMap.get(makeOverrideKey(targetProfileId, symbol)) ?? null;
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(next: BrokerProfilesStoreState): void {
    this.state = next;
    for (const listener of this.listeners) {
      listener();
    }
  }

  private resolveDb(
    dbArg?: WaleedTradingZoneLocalDb | null
  ): Promise<WaleedTradingZoneLocalDb | null> {
    return dbArg === undefined ? getLocalDbAsync() : Promise.resolve(dbArg);
  }

  async hydrateFromLocalDb(options?: {
    db?: WaleedTradingZoneLocalDb | null;
  }): Promise<BrokerProfilesStoreState> {
    if (!options?.db && this.state.hydratedFromDb) {
      return this.state;
    }
    if (!options?.db && this.hydratePromise) {
      return this.hydratePromise;
    }

    const work = (async (): Promise<BrokerProfilesStoreState> => {
      const db = await this.resolveDb(options?.db);
      if (!db) {
        const next: BrokerProfilesStoreState = { ...this.state, hydratedFromDb: true };
        this.emit(next);
        return next;
      }

      try {
        let profiles = await db.brokerProfiles.toArray();
        if (profiles.length === 0) {
          profiles = [DEFAULT_LOCAL_BROKER_PROFILE];
          await db.brokerProfiles.put(DEFAULT_LOCAL_BROKER_PROFILE);
        }

        const overrides = await db.instrumentOverrides.toArray();
        const savedActive = await db.kv.get(KV_ACTIVE_PROFILE_KEY);

        const sorted = sortProfiles(profiles);
        const requestedActiveId = this.activeDirty
          ? this.state.activeProfileId
          : typeof savedActive?.value === "string"
            ? savedActive.value
            : null;

        const validActiveId =
          (requestedActiveId && sorted.some((p) => p.id === requestedActiveId)
            ? requestedActiveId
            : null) ??
          sorted.find((p) => p.isDefault)?.id ??
          sorted[0]!.id;

        const next: BrokerProfilesStoreState = {
          ...this.state,
          profiles: sorted,
          overrides,
          overrideMap: buildOverrideMap(overrides),
          activeProfileId: validActiveId,
          hydratedFromDb: true,
        };
        this.emit(next);
        return next;
      } catch {
        const next: BrokerProfilesStoreState = { ...this.state, hydratedFromDb: true };
        this.emit(next);
        return next;
      } finally {
        this.hydratePromise = null;
      }
    })();

    if (!options?.db) {
      this.hydratePromise = work;
    }
    return work;
  }

  async setActiveProfile(
    profileId: string,
    options?: { db?: WaleedTradingZoneLocalDb | null }
  ): Promise<void> {
    if (!this.state.profiles.some((p) => p.id === profileId)) {
      return;
    }

    this.activeDirty = true;
    this.emit({
      ...this.state,
      activeProfileId: profileId,
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await db.kv.put({
        key: KV_ACTIVE_PROFILE_KEY,
        value: profileId,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  async createProfile(
    input: {
      id?: string;
      name: string;
      notes?: string | null;
      isDefault?: boolean;
      activate?: boolean;
    },
    options?: { db?: WaleedTradingZoneLocalDb | null; syncToServer?: boolean }
  ): Promise<BrokerProfile> {
    const now = new Date().toISOString();
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error("Broker profile name is required");
    }

    const shouldBeDefault = input.isDefault ?? false;
    const created: BrokerProfile = {
      id: input.id ?? generateUuid(),
      name: cleanName,
      notes: input.notes ?? null,
      isDefault: shouldBeDefault,
      createdAt: now,
      updatedAt: now,
    };

    const nextProfiles = sortProfiles([
      ...this.state.profiles.map((p) =>
        shouldBeDefault && p.isDefault ? { ...p, isDefault: false, updatedAt: now } : p
      ),
      created,
    ]);

    const nextActiveId = input.activate !== false ? created.id : this.state.activeProfileId;
    if (input.activate !== false) {
      this.activeDirty = true;
    }
    this.dirtyProfileIds.add(created.id);

    this.emit({
      ...this.state,
      profiles: nextProfiles,
      activeProfileId: nextActiveId,
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await db.brokerProfiles.bulkPut(nextProfiles);
      if (input.activate !== false) {
        await db.kv.put({
          key: KV_ACTIVE_PROFILE_KEY,
          value: nextActiveId,
          updatedAt: now,
        });
      }
    }

    if (options?.syncToServer) {
      void this.pushProfileCreateToServer(created);
    }

    return created;
  }

  async updateProfile(
    profileId: string,
    patch: { name?: string; notes?: string | null; isDefault?: boolean },
    options?: { db?: WaleedTradingZoneLocalDb | null; syncToServer?: boolean }
  ): Promise<BrokerProfile | null> {
    const existing = this.state.profiles.find((p) => p.id === profileId);
    if (!existing) return null;

    const now = new Date().toISOString();
    const updated: BrokerProfile = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
      ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault } : {}),
      updatedAt: now,
    };

    const nextProfiles = sortProfiles(
      this.state.profiles.map((p) => {
        if (p.id === profileId) return updated;
        if (patch.isDefault === true && p.isDefault) {
          return { ...p, isDefault: false, updatedAt: now };
        }
        return p;
      })
    );

    this.dirtyProfileIds.add(profileId);
    this.emit({
      ...this.state,
      profiles: nextProfiles,
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await db.brokerProfiles.bulkPut(nextProfiles);
    }

    if (options?.syncToServer) {
      void this.pushProfileUpdateToServer(profileId, patch);
    }

    return updated;
  }

  async upsertOverride(
    profileId: string,
    targetInstrument: { id?: string; symbol: string },
    patch: UpsertLocalOverrideInput,
    options?: { db?: WaleedTradingZoneLocalDb | null; syncToServer?: boolean }
  ): Promise<InstrumentSpecOverride> {
    const symbol = targetInstrument.symbol.trim().toUpperCase();
    const now = new Date().toISOString();
    const key = makeOverrideKey(profileId, symbol);
    const existing = this.state.overrideMap.get(key);

    const nextVerified = patch.verified ?? existing?.verified ?? false;
    const nextVerifiedAt =
      patch.verified !== undefined ? (patch.verified ? now : null) : (existing?.verifiedAt ?? null);

    const nextOverride: InstrumentSpecOverride = {
      id: existing?.id ?? generateUuid(),
      brokerProfileId: profileId,
      instrumentId: existing?.instrumentId ?? targetInstrument.id ?? `seed:${symbol}`,
      symbol,
      contractSize:
        patch.contractSize !== undefined ? patch.contractSize : (existing?.contractSize ?? null),
      pipSize: patch.pipSize !== undefined ? patch.pipSize : (existing?.pipSize ?? null),
      digits: patch.digits !== undefined ? patch.digits : (existing?.digits ?? null),
      volumeMin: patch.volumeMin !== undefined ? patch.volumeMin : (existing?.volumeMin ?? null),
      volumeStep:
        patch.volumeStep !== undefined ? patch.volumeStep : (existing?.volumeStep ?? null),
      volumeMax: patch.volumeMax !== undefined ? patch.volumeMax : (existing?.volumeMax ?? null),
      leverageCap:
        patch.leverageCap !== undefined ? patch.leverageCap : (existing?.leverageCap ?? null),
      symbolAlias:
        patch.symbolAlias !== undefined
          ? patch.symbolAlias || null
          : (existing?.symbolAlias ?? null),
      verified: nextVerified,
      verifiedAt: nextVerifiedAt,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const nextOverrides = existing
      ? this.state.overrides.map((item) => (item.id === existing.id ? nextOverride : item))
      : [...this.state.overrides, nextOverride];

    this.dirtyOverrideKeys.add(key);
    this.emit({
      ...this.state,
      overrides: nextOverrides,
      overrideMap: buildOverrideMap(nextOverrides),
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await db.instrumentOverrides.put(nextOverride);
    }

    if (options?.syncToServer) {
      void this.pushOverrideToServer(nextOverride);
    }

    return nextOverride;
  }

  async clearOverride(
    profileId: string,
    targetInstrument: { id?: string; symbol: string },
    options?: { db?: WaleedTradingZoneLocalDb | null; syncToServer?: boolean }
  ): Promise<void> {
    const symbol = targetInstrument.symbol.trim().toUpperCase();
    const key = makeOverrideKey(profileId, symbol);
    const existing = this.state.overrideMap.get(key);
    if (!existing) return;

    const nextOverrides = this.state.overrides.filter((item) => item.id !== existing.id);
    this.emit({
      ...this.state,
      overrides: nextOverrides,
      overrideMap: buildOverrideMap(nextOverrides),
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await db.instrumentOverrides.delete(existing.id);
    }

    if (options?.syncToServer) {
      const targetId = encodeURIComponent(existing.instrumentId || symbol);
      void fetch(
        `/api/v1/instruments/${targetId}/override?profile=${encodeURIComponent(profileId)}`,
        { method: "DELETE" }
      ).catch(() => undefined);
    }
  }

  private async pushProfileCreateToServer(profile: BrokerProfile): Promise<void> {
    try {
      const res = await fetch("/api/v1/broker-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: profile.id,
          name: profile.name,
          notes: profile.notes ?? null,
          isDefault: profile.isDefault,
        }),
      });
      if (res.ok) {
        this.dirtyProfileIds.delete(profile.id);
      }
    } catch {
      // Keep dirty flag for next sync
    }
  }

  private async pushProfileUpdateToServer(
    profileId: string,
    patch: { name?: string; notes?: string | null; isDefault?: boolean }
  ): Promise<void> {
    try {
      const res = await fetch(`/api/v1/broker-profiles?id=${encodeURIComponent(profileId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        this.dirtyProfileIds.delete(profileId);
      }
    } catch {
      // Keep dirty flag for next sync
    }
  }

  private async pushOverrideToServer(override: InstrumentSpecOverride): Promise<void> {
    try {
      const targetId = encodeURIComponent(override.instrumentId || override.symbol);
      const res = await fetch(
        `/api/v1/instruments/${targetId}/override?profile=${encodeURIComponent(override.brokerProfileId)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            symbol: override.symbol,
            contractSize: override.contractSize ?? null,
            pipSize: override.pipSize ?? null,
            digits: override.digits ?? null,
            volumeMin: override.volumeMin ?? null,
            volumeStep: override.volumeStep ?? null,
            volumeMax: override.volumeMax ?? null,
            leverageCap: override.leverageCap ?? null,
            symbolAlias: override.symbolAlias ?? null,
            verified: override.verified,
          }),
        }
      );
      if (res.ok) {
        this.dirtyOverrideKeys.delete(makeOverrideKey(override.brokerProfileId, override.symbol));
      }
    } catch {
      // Keep dirty flag for next sync
    }
  }

  async syncWithServer(options?: {
    db?: WaleedTradingZoneLocalDb | null;
  }): Promise<BrokerProfilesStoreState> {
    this.emit({ ...this.state, isSyncing: true, syncError: null });
    try {
      const res = await fetch("/api/v1/broker-profiles", {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok) {
        this.emit({
          ...this.state,
          isSyncing: false,
          syncError: res.status === 401 ? null : `Sync error (${res.status})`,
        });
        return this.state;
      }

      const json = (await res.json()) as { ok?: boolean; data?: unknown };
      const { brokerProfilesListResponseSchema } = await import("../schemas");
      const parsed = brokerProfilesListResponseSchema.safeParse(json?.data);
      if (!json?.ok || !parsed.success) {
        this.emit({
          ...this.state,
          isSyncing: false,
          syncError: "Invalid broker profiles payload",
        });
        return this.state;
      }

      const serverProfiles = parsed.data.profiles;
      const serverOverrides = parsed.data.overrides;

      // Map the local default placeholder profile ("0000...0001") to the user's server VebsonFX/default profile
      const serverDefaultProfile =
        serverProfiles.find((p) => p.name === DEFAULT_BROKER_PROFILE_NAME) ??
        serverProfiles.find((p) => p.isDefault) ??
        serverProfiles[0];

      const profileIdRemap = new Map<string, string>();
      if (serverDefaultProfile && serverDefaultProfile.id !== DEFAULT_BROKER_PROFILE_ID) {
        profileIdRemap.set(DEFAULT_BROKER_PROFILE_ID, serverDefaultProfile.id);
      }

      const serverProfileIds = new Set(serverProfiles.map((p) => p.id));
      const localProfilesOnly = this.state.profiles.filter(
        (p) => p.id !== DEFAULT_BROKER_PROFILE_ID && !serverProfileIds.has(p.id)
      );

      for (const localProf of localProfilesOnly) {
        await this.pushProfileCreateToServer(localProf);
      }

      const mergedProfiles = sortProfiles([...serverProfiles, ...localProfilesOnly]);

      // Remap local overrides created against DEFAULT_BROKER_PROFILE_ID to the server default UUID
      const remappedLocalOverrides = this.state.overrides.map((ov) => {
        const mappedProfileId = profileIdRemap.get(ov.brokerProfileId) ?? ov.brokerProfileId;
        return mappedProfileId === ov.brokerProfileId
          ? ov
          : { ...ov, brokerProfileId: mappedProfileId };
      });

      const mergedOverrideMap = new Map<string, InstrumentSpecOverride>();
      for (const srvOv of serverOverrides) {
        mergedOverrideMap.set(makeOverrideKey(srvOv.brokerProfileId, srvOv.symbol), srvOv);
      }

      for (const locOv of remappedLocalOverrides) {
        const key = makeOverrideKey(locOv.brokerProfileId, locOv.symbol);
        const srvOv = mergedOverrideMap.get(key);
        if (!srvOv || Date.parse(locOv.updatedAt) > Date.parse(srvOv.updatedAt)) {
          mergedOverrideMap.set(key, locOv);
          await this.pushOverrideToServer(locOv);
        }
      }

      const mergedOverrides = [...mergedOverrideMap.values()];
      const remappedActive =
        profileIdRemap.get(this.state.activeProfileId) ?? this.state.activeProfileId;
      const validActive = mergedProfiles.some((p) => p.id === remappedActive)
        ? remappedActive
        : (serverDefaultProfile?.id ?? mergedProfiles[0]?.id ?? DEFAULT_BROKER_PROFILE_ID);

      const db = await this.resolveDb(options?.db);
      if (db) {
        await db.brokerProfiles.clear();
        await db.brokerProfiles.bulkPut(mergedProfiles);
        await db.instrumentOverrides.clear();
        await db.instrumentOverrides.bulkPut(mergedOverrides);
        await db.kv.put({
          key: KV_ACTIVE_PROFILE_KEY,
          value: validActive,
          updatedAt: new Date().toISOString(),
        });
      }

      const next: BrokerProfilesStoreState = {
        profiles: mergedProfiles,
        overrides: mergedOverrides,
        overrideMap: mergedOverrideMap,
        activeProfileId: validActive,
        hydratedFromDb: true,
        isSyncing: false,
        syncError: null,
      };
      this.emit(next);
      return next;
    } catch {
      this.emit({ ...this.state, isSyncing: false, syncError: "Offline" });
      return this.state;
    }
  }

  resetForTesting(): void {
    this.activeDirty = false;
    this.dirtyProfileIds.clear();
    this.dirtyOverrideKeys.clear();
    this.hydratePromise = null;
    this.emit({
      profiles: [DEFAULT_LOCAL_BROKER_PROFILE],
      overrides: [],
      overrideMap: new Map(),
      activeProfileId: DEFAULT_LOCAL_BROKER_PROFILE.id,
      hydratedFromDb: false,
      isSyncing: false,
      syncError: null,
    });
  }
}

export const brokerProfilesStore = new BrokerProfilesClientStore();
