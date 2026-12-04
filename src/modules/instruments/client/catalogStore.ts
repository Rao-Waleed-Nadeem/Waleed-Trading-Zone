import type { WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import { getLocalDbAsync } from "@/core/storage/localDbAsync";
import type { CreateInstrumentBody } from "../schemas";
import { InstrumentSearchIndex, type SearchOptions } from "../search";
import { BUNDLED_SEED_INSTRUMENTS } from "../seed";
import type { CatalogInstrument } from "../types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const META_CATALOG_ETAG = "catalog_etag";
const META_CATALOG_SYNCED_AT = "catalog_synced_at";

export interface CatalogSnapshot {
  instruments: readonly CatalogInstrument[];
  bySymbol: ReadonlyMap<string, CatalogInstrument>;
  hydratedFromDb: boolean;
  lastSyncedAt: string | null;
  etag: string | null;
}

export type CatalogListener = () => void;

class CatalogStore {
  private index = new InstrumentSearchIndex(BUNDLED_SEED_INSTRUMENTS);
  private bySymbol = new Map<string, CatalogInstrument>(
    BUNDLED_SEED_INSTRUMENTS.map((item) => [item.symbol, item])
  );
  private hydratedFromDb = false;
  private lastSyncedAt: string | null = null;
  private etag: string | null = null;
  private snapshot: CatalogSnapshot = {
    instruments: this.index.all,
    bySymbol: this.bySymbol,
    hydratedFromDb: this.hydratedFromDb,
    lastSyncedAt: this.lastSyncedAt,
    etag: this.etag,
  };
  private readonly listeners = new Set<CatalogListener>();

  search(query?: string, options?: SearchOptions): CatalogInstrument[] {
    return this.index.search(query, options);
  }

  getBySymbol(symbol: string): CatalogInstrument | undefined {
    return this.bySymbol.get(symbol.trim().toUpperCase());
  }

  getSnapshot(): CatalogSnapshot {
    return this.snapshot;
  }

  subscribe(listener: CatalogListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setInstruments(
    instruments: readonly CatalogInstrument[],
    meta?: { hydratedFromDb?: boolean; etag?: string | null; lastSyncedAt?: string | null }
  ): void {
    const deduped = new Map<string, CatalogInstrument>();
    for (const item of instruments) {
      const normalized: CatalogInstrument = {
        ...item,
        symbol: item.symbol.trim().toUpperCase(),
      };
      deduped.set(normalized.symbol, normalized);
    }

    this.bySymbol = deduped;
    this.index = new InstrumentSearchIndex(Array.from(deduped.values()));

    if (meta?.hydratedFromDb !== undefined) {
      this.hydratedFromDb = meta.hydratedFromDb;
    }
    if (meta?.etag !== undefined) {
      this.etag = meta.etag;
    }
    if (meta?.lastSyncedAt !== undefined) {
      this.lastSyncedAt = meta.lastSyncedAt;
    }

    this.snapshot = {
      instruments: this.index.all,
      bySymbol: this.bySymbol,
      hydratedFromDb: this.hydratedFromDb,
      lastSyncedAt: this.lastSyncedAt,
      etag: this.etag,
    };

    for (const listener of this.listeners) {
      listener();
    }
  }

  async hydrateFromLocalDb(dbArg?: WaleedTradingZoneLocalDb | null): Promise<CatalogSnapshot> {
    const db = dbArg === undefined ? await getLocalDbAsync() : dbArg;
    if (!db) {
      return this.snapshot;
    }

    try {
      const [storedInstruments, etagMeta, syncedAtMeta] = await Promise.all([
        db.instruments.toArray(),
        db.meta.get(META_CATALOG_ETAG),
        db.meta.get(META_CATALOG_SYNCED_AT),
      ]);

      if (storedInstruments.length === 0) {
        await db.instruments.bulkPut([...BUNDLED_SEED_INSTRUMENTS]);
        this.hydratedFromDb = true;
        this.etag = etagMeta?.value ?? null;
        this.lastSyncedAt = syncedAtMeta?.value ?? null;
        this.snapshot = {
          instruments: this.index.all,
          bySymbol: this.bySymbol,
          hydratedFromDb: this.hydratedFromDb,
          lastSyncedAt: this.lastSyncedAt,
          etag: this.etag,
        };
        for (const listener of this.listeners) {
          listener();
        }
      } else {
        // Merge bundled seed first so new seed defaults appear even if already cached,
        // while letting stored Dexie items override seed entries.
        const merged = new Map<string, CatalogInstrument>(
          BUNDLED_SEED_INSTRUMENTS.map((item) => [item.symbol, item])
        );
        for (const item of storedInstruments) {
          const sym = item.symbol.trim().toUpperCase();
          const seedItem = merged.get(sym);
          merged.set(
            sym,
            seedItem && item.source === "seed"
              ? { ...seedItem, id: item.id, verified: seedItem.verified || item.verified }
              : item
          );
        }
        this.setInstruments(Array.from(merged.values()), {
          hydratedFromDb: true,
          etag: etagMeta?.value ?? null,
          lastSyncedAt: syncedAtMeta?.value ?? null,
        });
      }
    } catch {
      // Keep bundled seed instruments active if IndexedDB is unavailable or blocked.
    }

    return this.snapshot;
  }

  async upsertInstruments(
    items: readonly CatalogInstrument[],
    dbArg?: WaleedTradingZoneLocalDb | null
  ): Promise<void> {
    const normalized = items.map((item) => ({
      ...item,
      symbol: item.symbol.trim().toUpperCase(),
    }));

    const merged = new Map(this.bySymbol);
    for (const item of normalized) {
      merged.set(item.symbol, item);
    }
    this.setInstruments(Array.from(merged.values()));

    const db = dbArg === undefined ? await getLocalDbAsync() : dbArg;
    if (db) {
      try {
        await db.instruments.bulkPut(normalized);
      } catch {
        // Non-fatal: in-memory cache already has the updated entries.
      }
    }
  }

  async refreshInBackground(options?: {
    db?: WaleedTradingZoneLocalDb | null;
    fetchImpl?: typeof fetch;
    endpoint?: string;
  }): Promise<{ status: "updated" | "not_modified" | "offline_or_error" }> {
    const fetchFn = options?.fetchImpl ?? (typeof fetch === "function" ? fetch : null);
    if (!fetchFn) {
      return { status: "offline_or_error" };
    }

    const db = options?.db === undefined ? await getLocalDbAsync() : options.db;
    const endpoint = options?.endpoint ?? "/api/v1/instruments/catalog";

    try {
      const headers: Record<string, string> = {};
      if (this.etag) {
        headers["If-None-Match"] = this.etag;
      }

      const response = await fetchFn(endpoint, { headers });
      const nowIso = new Date().toISOString();

      if (response.status === 304) {
        this.setInstruments(this.index.all, { lastSyncedAt: nowIso });
        if (db) {
          await db.meta.put({ key: META_CATALOG_SYNCED_AT, value: nowIso, updatedAt: nowIso });
        }
        return { status: "not_modified" };
      }

      if (!response.ok) {
        return { status: "offline_or_error" };
      }

      const payload = (await response.json()) as {
        ok?: boolean;
        data?: { etag?: string; instruments?: CatalogInstrument[] };
      };

      if (!payload.ok || !payload.data || !Array.isArray(payload.data.instruments)) {
        return { status: "offline_or_error" };
      }

      const serverItems = payload.data.instruments;
      const nextEtag = payload.data.etag ?? response.headers.get("etag") ?? null;

      // Preserve user-added or locally verified instruments while refreshing server catalog
      const merged = new Map<string, CatalogInstrument>();
      for (const serverItem of serverItems) {
        const key = serverItem.symbol.trim().toUpperCase();
        merged.set(key, {
          ...serverItem,
          symbol: key,
        });
      }
      for (const existing of this.bySymbol.values()) {
        if (existing.source !== "seed" || existing.verified) {
          merged.set(existing.symbol, existing);
        }
      }

      const nextList = Array.from(merged.values());
      this.setInstruments(nextList, {
        hydratedFromDb: true,
        etag: nextEtag,
        lastSyncedAt: nowIso,
      });

      if (db) {
        await db.transaction("rw", db.instruments, db.meta, async () => {
          await db.instruments.bulkPut(nextList);
          if (nextEtag) {
            await db.meta.put({ key: META_CATALOG_ETAG, value: nextEtag, updatedAt: nowIso });
          }
          await db.meta.put({ key: META_CATALOG_SYNCED_AT, value: nowIso, updatedAt: nowIso });
        });
      }

      return { status: "updated" };
    } catch {
      return { status: "offline_or_error" };
    }
  }

  async saveInstrument(
    input: CreateInstrumentBody,
    options?: {
      db?: WaleedTradingZoneLocalDb | null;
      fetchImpl?: typeof fetch;
      syncToServer?: boolean;
    }
  ): Promise<{ instrument: CatalogInstrument; synced: boolean }> {
    const symbol = input.symbol.trim().toUpperCase();
    const existing = this.bySymbol.get(symbol);
    const nowIso = new Date().toISOString();

    const localInstrument: CatalogInstrument = {
      id: existing?.id ?? `local:${symbol}`,
      symbol,
      name: input.name.trim(),
      assetClass: input.assetClass,
      ...(input.baseCcy ? { baseCcy: input.baseCcy.trim().toUpperCase() } : {}),
      quoteCcy: input.quoteCcy.trim().toUpperCase(),
      contractSize: input.contractSize,
      pipSize: input.pipSize,
      digits: input.digits,
      volumeMin: input.volumeMin,
      volumeStep: input.volumeStep,
      volumeMax: input.volumeMax,
      ...(input.leverageCap !== null && input.leverageCap !== undefined
        ? { leverageCap: input.leverageCap }
        : {}),
      ...(input.yahooSymbol ? { yahooSymbol: input.yahooSymbol } : {}),
      ...(input.binanceSymbol ? { binanceSymbol: input.binanceSymbol } : {}),
      source: input.source,
      verified: input.verified,
      updatedAt: nowIso,
    };

    await this.upsertInstruments([localInstrument], options?.db);

    if (options?.syncToServer === false) {
      return { instrument: localInstrument, synced: false };
    }

    const fetchFn = options?.fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);
    if (!fetchFn) {
      return { instrument: localInstrument, synced: false };
    }

    try {
      const hasServerUuid = existing?.id ? UUID_PATTERN.test(existing.id) : false;
      const response = hasServerUuid
        ? await fetchFn(`/api/v1/instruments/${existing!.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: localInstrument.name,
              assetClass: localInstrument.assetClass,
              baseCcy: localInstrument.baseCcy ?? null,
              quoteCcy: localInstrument.quoteCcy,
              contractSize: localInstrument.contractSize,
              pipSize: localInstrument.pipSize,
              digits: localInstrument.digits,
              volumeMin: localInstrument.volumeMin,
              volumeStep: localInstrument.volumeStep,
              volumeMax: localInstrument.volumeMax,
              leverageCap: localInstrument.leverageCap ?? null,
              yahooSymbol: localInstrument.yahooSymbol ?? null,
              binanceSymbol: localInstrument.binanceSymbol ?? null,
              verified: localInstrument.verified,
            }),
          })
        : await fetchFn("/api/v1/instruments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              symbol: localInstrument.symbol,
              name: localInstrument.name,
              assetClass: localInstrument.assetClass,
              ...(localInstrument.baseCcy ? { baseCcy: localInstrument.baseCcy } : {}),
              quoteCcy: localInstrument.quoteCcy,
              contractSize: localInstrument.contractSize,
              pipSize: localInstrument.pipSize,
              digits: localInstrument.digits,
              volumeMin: localInstrument.volumeMin,
              volumeStep: localInstrument.volumeStep,
              volumeMax: localInstrument.volumeMax,
              leverageCap: localInstrument.leverageCap ?? null,
              yahooSymbol: localInstrument.yahooSymbol ?? null,
              binanceSymbol: localInstrument.binanceSymbol ?? null,
              source: localInstrument.source,
              verified: localInstrument.verified,
            }),
          });

      if (!response.ok) {
        return { instrument: localInstrument, synced: false };
      }

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        data?: { instrument?: CatalogInstrument };
      } | null;

      if (payload?.ok && payload.data?.instrument) {
        await this.upsertInstruments([payload.data.instrument], options?.db);
        return { instrument: payload.data.instrument, synced: true };
      }
      return { instrument: localInstrument, synced: false };
    } catch {
      return { instrument: localInstrument, synced: false };
    }
  }

  async syncUserInstruments(options?: {
    db?: WaleedTradingZoneLocalDb | null;
    fetchImpl?: typeof fetch;
  }): Promise<void> {
    const fetchFn = options?.fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);
    if (!fetchFn) return;

    try {
      const response = await fetchFn("/api/v1/instruments?scope=mine&limit=100", {
        cache: "no-store",
      });
      if (!response.ok) return;

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        data?: { instruments?: CatalogInstrument[] };
      } | null;

      if (
        payload?.ok &&
        Array.isArray(payload.data?.instruments) &&
        payload.data.instruments.length > 0
      ) {
        await this.upsertInstruments(payload.data.instruments, options?.db);
      }
    } catch {
      // Offline / optional sync: keep local catalog untouched.
    }
  }

  async initSync(options?: {
    db?: WaleedTradingZoneLocalDb | null;
    fetchImpl?: typeof fetch;
    endpoint?: string;
  }): Promise<CatalogSnapshot> {
    await this.hydrateFromLocalDb(options?.db);
    void this.refreshInBackground(options);
    return this.snapshot;
  }

  resetForTests(): void {
    this.hydratedFromDb = false;
    this.lastSyncedAt = null;
    this.etag = null;
    this.setInstruments(BUNDLED_SEED_INSTRUMENTS, {
      hydratedFromDb: false,
      etag: null,
      lastSyncedAt: null,
    });
  }
}

export const catalogStore = new CatalogStore();
