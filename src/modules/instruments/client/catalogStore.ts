import { getLocalDb, type WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import { InstrumentSearchIndex, type SearchOptions } from "../search";
import { BUNDLED_SEED_INSTRUMENTS } from "../seed";
import type { CatalogInstrument } from "../types";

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

  constructor() {
    // Pre-warm Fuse.js JIT once at module init so the first keystroke is sub-millisecond.
    this.index.search("eur");
    this.index.search("gold");
  }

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
    const db = dbArg === undefined ? getLocalDb() : dbArg;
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
        const seedItems = [...BUNDLED_SEED_INSTRUMENTS];
        await db.instruments.bulkPut(seedItems);
        this.setInstruments(seedItems, {
          hydratedFromDb: true,
          etag: etagMeta?.value ?? null,
          lastSyncedAt: syncedAtMeta?.value ?? null,
        });
      } else {
        // Merge bundled seed first so new seed defaults appear even if already cached,
        // while letting stored Dexie items override seed entries.
        const merged = new Map<string, CatalogInstrument>(
          BUNDLED_SEED_INSTRUMENTS.map((item) => [item.symbol, item])
        );
        for (const item of storedInstruments) {
          merged.set(item.symbol.trim().toUpperCase(), item);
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

    const db = dbArg === undefined ? getLocalDb() : dbArg;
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

    const db = options?.db === undefined ? getLocalDb() : options.db;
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

      // Preserve any local-only items (e.g. offline user additions) while refreshing server rows
      const merged = new Map<string, CatalogInstrument>();
      for (const existing of this.bySymbol.values()) {
        if (existing.source !== "seed") {
          merged.set(existing.symbol, existing);
        }
      }
      for (const serverItem of serverItems) {
        merged.set(serverItem.symbol.trim().toUpperCase(), {
          ...serverItem,
          symbol: serverItem.symbol.trim().toUpperCase(),
        });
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
