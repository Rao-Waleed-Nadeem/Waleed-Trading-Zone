import type { WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import { getLocalDbAsync } from "@/core/storage/localDbAsync";

export const FX_REFRESH_INTERVAL_MS = 60_000;
const KV_FX_RATES_KEY = "fx:rates";
const KV_FX_OVERRIDES_KEY = "fx:overrides";

interface StoredFxRatesRecord {
  base: "USD";
  rates: Record<string, number>;
  asOf: string;
  source: string;
}

export interface FxStoreState {
  base: "USD";
  rates: Readonly<Record<string, number>>;
  manualOverrides: Readonly<Record<string, number>>;
  asOf: string | null;
  source: string | null;
  hydratedFromDb: boolean;
  isRefreshing: boolean;
  error: string | null;
}

const INITIAL_STATE: FxStoreState = {
  base: "USD",
  rates: {},
  manualOverrides: {},
  asOf: null,
  source: null,
  hydratedFromDb: false,
  isRefreshing: false,
  error: null,
};

function isValidRateMap(value: unknown): value is Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every(
    (entry) => typeof entry === "number" && Number.isFinite(entry) && entry > 0
  );
}

function parseStoredRates(raw: unknown): StoredFxRatesRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    obj.base !== "USD" ||
    typeof obj.asOf !== "string" ||
    typeof obj.source !== "string" ||
    !isValidRateMap(obj.rates)
  ) {
    return null;
  }
  return {
    base: "USD",
    rates: { USD: 1, ...obj.rates },
    asOf: obj.asOf,
    source: obj.source,
  };
}

function parseStoredOverrides(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const cleaned: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw)) {
    const normalizedKey = key.trim().toUpperCase();
    if (normalizedKey && typeof value === "number" && Number.isFinite(value) && value > 0) {
      cleaned[normalizedKey] = value;
    }
  }
  return cleaned;
}

export function normalizeOverridePairKey(fromCcy: string, toCcy: string): string {
  return `${fromCcy.trim().toUpperCase()}/${toCcy.trim().toUpperCase()}`;
}

export class FxClientStore {
  private state: FxStoreState = { ...INITIAL_STATE };
  private readonly listeners = new Set<() => void>();
  private hydratePromise: Promise<FxStoreState> | null = null;
  private overridesDirty = false;
  private refreshSequence = 0;

  getSnapshot = (): FxStoreState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(next: Partial<FxStoreState>): void {
    this.state = {
      ...this.state,
      ...next,
    };
    for (const listener of this.listeners) {
      listener();
    }
  }

  async hydrateFromLocalDb(dbOverride?: WaleedTradingZoneLocalDb | null): Promise<FxStoreState> {
    if (this.hydratePromise && !dbOverride) {
      return this.hydratePromise;
    }

    const work = (async (): Promise<FxStoreState> => {
      const db = dbOverride === undefined ? await getLocalDbAsync() : dbOverride;
      if (!db) {
        this.emit({ hydratedFromDb: true });
        return this.state;
      }

      try {
        const [ratesEntry, overridesEntry] = await Promise.all([
          db.kv.get(KV_FX_RATES_KEY),
          db.kv.get(KV_FX_OVERRIDES_KEY),
        ]);

        const storedRates = parseStoredRates(ratesEntry?.value);
        const storedOverrides = parseStoredOverrides(overridesEntry?.value);

        const patch: Partial<FxStoreState> = { hydratedFromDb: true };

        if (storedRates) {
          const currentTs = this.state.asOf
            ? Date.parse(this.state.asOf)
            : Number.NEGATIVE_INFINITY;
          const storedTs = Date.parse(storedRates.asOf);
          const hasNoRatesYet = Object.keys(this.state.rates).length === 0;

          if (hasNoRatesYet || (Number.isFinite(storedTs) && storedTs > currentTs)) {
            patch.rates = storedRates.rates;
            patch.asOf = storedRates.asOf;
            patch.source = storedRates.source;
          }
        }

        if (storedOverrides && !this.overridesDirty) {
          patch.manualOverrides = storedOverrides;
        }

        this.emit(patch);
      } catch {
        this.emit({ hydratedFromDb: true });
      }
      return this.state;
    })();

    if (!dbOverride) {
      this.hydratePromise = work;
    }
    return work;
  }

  async refreshFromServer(options?: {
    fetchImpl?: typeof fetch;
    db?: WaleedTradingZoneLocalDb | null;
  }): Promise<{ ok: boolean; error?: string }> {
    const fetchFn = options?.fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);
    if (!fetchFn) {
      return { ok: false, error: "Fetch API unavailable" };
    }

    const db = options?.db === undefined ? await getLocalDbAsync() : options.db;
    const seq = ++this.refreshSequence;
    this.emit({ isRefreshing: true });

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6_000);

    try {
      const response = await fetchFn("/api/v1/fx/rates", {
        cache: "no-store",
        signal: controller.signal,
      });

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const apiMsg =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          payload.error &&
          typeof payload.error === "object" &&
          "message" in payload.error &&
          typeof payload.error.message === "string"
            ? payload.error.message
            : null;
        throw new Error(apiMsg ?? `FX provider returned HTTP ${response.status}`);
      }

      if (
        !payload ||
        typeof payload !== "object" ||
        !("ok" in payload) ||
        payload.ok !== true ||
        !("data" in payload)
      ) {
        throw new Error("Unexpected response from FX rates API");
      }

      const parsed = parseStoredRates(payload.data);
      if (!parsed) {
        throw new Error("Invalid FX rates payload received");
      }

      if (seq !== this.refreshSequence) {
        return { ok: true };
      }

      const nextRates: Record<string, number> = {
        USD: 1,
        ...parsed.rates,
      };

      this.emit({
        rates: nextRates,
        asOf: parsed.asOf,
        source: parsed.source,
        isRefreshing: false,
        error: null,
      });

      if (db) {
        const stored: StoredFxRatesRecord = {
          base: "USD",
          rates: nextRates,
          asOf: parsed.asOf,
          source: parsed.source,
        };
        await db.kv
          .put({
            key: KV_FX_RATES_KEY,
            value: stored,
            updatedAt: new Date().toISOString(),
          })
          .catch(() => undefined);
      }

      return { ok: true };
    } catch (error) {
      const hasCached = Object.keys(this.state.rates).length > 0;
      const reason =
        error instanceof Error && error.name === "AbortError"
          ? "FX rate request timed out"
          : error instanceof Error
            ? error.message
            : "Live FX rates unavailable";

      const message = hasCached
        ? `${reason} Using last cached FX rates.`
        : `${reason} Enter a manual FX rate to convert non-USD accounts.`;

      this.emit({
        isRefreshing: false,
        error: message,
      });
      return { ok: false, error: message };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async setManualOverride(
    pairKey: string,
    rate: number | null,
    dbOverride?: WaleedTradingZoneLocalDb | null
  ): Promise<void> {
    this.overridesDirty = true;
    const normalizedKey = pairKey.trim().toUpperCase();
    const nextOverrides: Record<string, number> = { ...this.state.manualOverrides };

    if (rate !== null && Number.isFinite(rate) && rate > 0) {
      nextOverrides[normalizedKey] = rate;
    } else {
      delete nextOverrides[normalizedKey];
    }

    this.emit({ manualOverrides: nextOverrides });

    const db = dbOverride === undefined ? await getLocalDbAsync() : dbOverride;
    if (db) {
      await db.kv
        .put({
          key: KV_FX_OVERRIDES_KEY,
          value: nextOverrides,
          updatedAt: new Date().toISOString(),
        })
        .catch(() => undefined);
    }
  }

  async clearManualOverrides(dbOverride?: WaleedTradingZoneLocalDb | null): Promise<void> {
    this.overridesDirty = true;
    this.emit({ manualOverrides: {} });

    const db = dbOverride === undefined ? await getLocalDbAsync() : dbOverride;
    if (db) {
      await db.kv
        .put({
          key: KV_FX_OVERRIDES_KEY,
          value: {},
          updatedAt: new Date().toISOString(),
        })
        .catch(() => undefined);
    }
  }

  startBackgroundRefresh(options?: {
    intervalMs?: number;
    db?: WaleedTradingZoneLocalDb | null;
    fetchImpl?: typeof fetch;
  }): () => void {
    const intervalMs = options?.intervalMs ?? FX_REFRESH_INTERVAL_MS;
    let disposed = false;

    void this.hydrateFromLocalDb(options?.db).then(() => {
      if (!disposed) {
        return this.refreshFromServer({
          db: options?.db,
          fetchImpl: options?.fetchImpl,
        });
      }
      return undefined;
    });

    const intervalId = setInterval(() => {
      if (!disposed) {
        void this.refreshFromServer({
          db: options?.db,
          fetchImpl: options?.fetchImpl,
        });
      }
    }, intervalMs);

    const onOnline = () => {
      if (!disposed) {
        void this.refreshFromServer({
          db: options?.db,
          fetchImpl: options?.fetchImpl,
        });
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("online", onOnline);
    }

    return () => {
      disposed = true;
      clearInterval(intervalId);
      if (typeof window !== "undefined") {
        window.removeEventListener("online", onOnline);
      }
    };
  }

  resetForTests(): void {
    this.state = { ...INITIAL_STATE };
    this.hydratePromise = null;
    this.overridesDirty = false;
    this.refreshSequence = 0;
  }
}

export const fxStore = new FxClientStore();
