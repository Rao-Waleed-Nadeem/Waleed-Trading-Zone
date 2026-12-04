import { appEventBus } from "@/core/events/bus";
import type { WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import { getLocalDbAsync } from "@/core/storage/localDbAsync";
import { accountsStore } from "@/modules/accounts/client/accountsStore";
import { computeTradePnlFromSnapshot } from "../pnl";
import type { TradeCalcSnapshot, TradeRecord, TradeStatus } from "../types";

export const LOCAL_DEFAULT_ACCOUNT_ID = "local-default-account";

export interface JournalStoreState {
  trades: readonly TradeRecord[];
  hydratedFromDb: boolean;
  isSyncing: boolean;
  syncError: string | null;
}

export interface SavePlannedTradeInput {
  id?: string;
  tradingAccountId?: string | null;
  instrumentId?: string | null;
  symbol: string;
  direction: "LONG" | "SHORT";
  entry: number;
  sl: number;
  tp: number;
  lots: number;
  riskAmount: number;
  riskPercent: number;
  rr: number;
  setup?: string;
  notes?: string;
  calcSnapshot: TradeCalcSnapshot;
}

const INITIAL_STATE: JournalStoreState = {
  trades: [],
  hydratedFromDb: false,
  isSyncing: false,
  syncError: null,
};

function sortTrades(list: readonly TradeRecord[]): TradeRecord[] {
  return [...list].sort((a, b) => Date.parse(b.plannedAt) - Date.parse(a.plannedAt));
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

export class JournalClientStore {
  private state: JournalStoreState = { ...INITIAL_STATE };
  private readonly listeners = new Set<() => void>();
  private hydratePromise: Promise<JournalStoreState> | null = null;

  getSnapshot = (): JournalStoreState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(patch: Partial<JournalStoreState>): void {
    this.state = { ...this.state, ...patch };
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
  }): Promise<JournalStoreState> {
    if (!options?.db && this.state.hydratedFromDb) {
      return this.state;
    }
    if (!options?.db && this.hydratePromise) {
      return this.hydratePromise;
    }

    const work = (async (): Promise<JournalStoreState> => {
      const db = await this.resolveDb(options?.db);
      if (!db) {
        this.emit({ hydratedFromDb: true });
        return this.state;
      }

      try {
        const stored = await db.trades.toArray();
        const existingMap = new Map(this.state.trades.map((t) => [t.id, t]));
        for (const item of stored) {
          if (!existingMap.has(item.id)) {
            existingMap.set(item.id, item);
          }
        }
        this.emit({
          trades: sortTrades(Array.from(existingMap.values())),
          hydratedFromDb: true,
        });
        return this.state;
      } catch {
        this.emit({ hydratedFromDb: true });
        return this.state;
      } finally {
        this.hydratePromise = null;
      }
    })();

    if (!options?.db) {
      this.hydratePromise = work;
    }
    return work;
  }

  async savePlan(
    input: SavePlannedTradeInput,
    options?: { db?: WaleedTradingZoneLocalDb | null; syncToServer?: boolean }
  ): Promise<TradeRecord> {
    const nowIso = new Date().toISOString();
    const id = input.id ?? generateUuid();
    const symbol = input.symbol.trim().toUpperCase();

    const record: TradeRecord = {
      id,
      tradingAccountId: input.tradingAccountId || LOCAL_DEFAULT_ACCOUNT_ID,
      instrumentId: input.instrumentId || `seed:${symbol}`,
      symbol,
      accountCcy: input.calcSnapshot.accountCcy,
      accountName: input.calcSnapshot.accountName,
      direction: input.direction,
      status: "planned",
      entry: input.entry,
      sl: input.sl,
      tp: input.tp,
      lots: input.lots,
      riskAmount: input.riskAmount,
      riskPercent: input.riskPercent,
      rr: input.rr,
      plannedAt: nowIso,
      openedAt: null,
      closedAt: null,
      exitPrice: null,
      pnl: null,
      fees: 0,
      setup: input.setup?.trim() || null,
      notes: input.notes?.trim() || null,
      screenshots: [],
      calcSnapshot: input.calcSnapshot,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextTrades = sortTrades([record, ...this.state.trades.filter((t) => t.id !== record.id)]);
    this.emit({ trades: nextTrades });

    appEventBus.emit("trade.planned", {
      tradeId: record.id,
      userId: "local",
      tradingAccountId: record.tradingAccountId,
      symbol: record.symbol,
      direction: record.direction,
      lots: record.lots,
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await db.trades.put(record).catch(() => undefined);
    }

    if (options?.syncToServer) {
      await this.pushTradeCreateToServer(record, options.db);
    }

    return this.state.trades.find((t) => t.id === id) ?? record;
  }

  async updateStatus(
    tradeId: string,
    status: TradeStatus,
    options?: { db?: WaleedTradingZoneLocalDb | null; syncToServer?: boolean }
  ): Promise<TradeRecord | null> {
    const existing = this.state.trades.find((t) => t.id === tradeId);
    if (!existing) return null;

    const nowIso = new Date().toISOString();
    const updated: TradeRecord = {
      ...existing,
      status,
      openedAt: status === "open" && !existing.openedAt ? nowIso : (existing.openedAt ?? null),
      updatedAt: nowIso,
    };

    this.emit({
      trades: sortTrades(this.state.trades.map((t) => (t.id === tradeId ? updated : t))),
    });

    if (status === "open" && existing.status !== "open") {
      appEventBus.emit("trade.opened", { tradeId: updated.id, userId: "local" });
    }

    const db = await this.resolveDb(options?.db);
    if (db) {
      await db.trades.put(updated).catch(() => undefined);
    }

    if (options?.syncToServer) {
      await this.pushTradeUpdateToServer(tradeId, { status }, options.db);
    }

    return updated;
  }

  async closeTrade(
    tradeId: string,
    params: { exitPrice: number; fees?: number },
    options?: {
      db?: WaleedTradingZoneLocalDb | null;
      syncToServer?: boolean;
      applyBalanceEvent?: boolean;
    }
  ): Promise<TradeRecord | null> {
    const existing = this.state.trades.find((t) => t.id === tradeId);
    if (!existing) return null;

    const fees = params.fees ?? existing.fees ?? 0;
    const pnl = computeTradePnlFromSnapshot({
      direction: existing.direction,
      entry: existing.entry,
      exitPrice: params.exitPrice,
      lots: existing.lots,
      fees,
      snapshot: {
        contractSize: existing.calcSnapshot.contractSize,
        fxRateUsed: existing.calcSnapshot.fxRateUsed,
      },
    });

    const nowIso = new Date().toISOString();
    const transitioningToClosed = existing.status !== "closed";
    const updated: TradeRecord = {
      ...existing,
      status: "closed",
      exitPrice: params.exitPrice,
      fees,
      pnl,
      closedAt: existing.closedAt ?? nowIso,
      updatedAt: nowIso,
    };

    this.emit({
      trades: sortTrades(this.state.trades.map((t) => (t.id === tradeId ? updated : t))),
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await db.trades.put(updated).catch(() => undefined);
    }

    const closeBalanceEventId = generateUuid();

    if (transitioningToClosed) {
      appEventBus.emit("trade.closed", {
        tradeId: updated.id,
        userId: "local",
        tradingAccountId: updated.tradingAccountId,
        pnl,
      });

      if (options?.applyBalanceEvent !== false && pnl !== 0) {
        await accountsStore
          .recordBalanceChange(
            updated.tradingAccountId,
            pnl,
            "trade",
            `${updated.symbol} ${updated.direction} ${updated.lots} lots closed @ ${params.exitPrice}`,
            {
              id: closeBalanceEventId,
              db: options?.db,
              autoSync: false,
              tradeId: updated.id,
            }
          )
          .catch(() => undefined);
      }
    }

    if (options?.syncToServer) {
      await this.pushTradeUpdateToServer(
        tradeId,
        {
          status: "closed",
          exitPrice: params.exitPrice,
          fees,
          ...(transitioningToClosed ? { balanceEventId: closeBalanceEventId } : {}),
        },
        options.db
      );
    }

    return this.state.trades.find((t) => t.id === tradeId) ?? updated;
  }

  private async pushTradeCreateToServer(
    trade: TradeRecord,
    dbArg?: WaleedTradingZoneLocalDb | null
  ): Promise<void> {
    try {
      const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      const res = await fetch("/api/v1/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: trade.id,
          ...(uuidPattern.test(trade.tradingAccountId)
            ? { tradingAccountId: trade.tradingAccountId }
            : {}),
          ...(uuidPattern.test(trade.instrumentId) ? { instrumentId: trade.instrumentId } : {}),
          symbol: trade.symbol,
          direction: trade.direction,
          entry: trade.entry,
          sl: trade.sl,
          tp: trade.tp,
          lots: trade.lots,
          riskAmount: trade.riskAmount,
          riskPercent: trade.riskPercent,
          rr: trade.rr,
          ...(trade.setup ? { setup: trade.setup } : {}),
          ...(trade.notes ? { notes: trade.notes } : {}),
          calcSnapshot: trade.calcSnapshot,
        }),
      });
      if (!res.ok) return;

      const json = (await res.json()) as { ok?: boolean; data?: { trade?: TradeRecord } };
      if (json.ok && json.data?.trade) {
        const serverTrade = json.data.trade;
        const next = sortTrades(
          this.state.trades.map((item) => (item.id === serverTrade.id ? serverTrade : item))
        );
        this.emit({ trades: next });
        const db = await this.resolveDb(dbArg);
        if (db) {
          await db.trades.put(serverTrade).catch(() => undefined);
        }
      }
    } catch {
      // Offline / network error — stays persisted locally in Dexie
    }
  }

  private async pushTradeUpdateToServer(
    tradeId: string,
    patch: { status?: TradeStatus; exitPrice?: number; fees?: number; balanceEventId?: string },
    dbArg?: WaleedTradingZoneLocalDb | null
  ): Promise<void> {
    try {
      const res = await fetch(`/api/v1/trades/${encodeURIComponent(tradeId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) return;

      const json = (await res.json()) as {
        ok?: boolean;
        data?: { trade?: TradeRecord };
      };
      if (json.ok && json.data?.trade) {
        const serverTrade = json.data.trade;
        this.emit({
          trades: sortTrades(
            this.state.trades.map((item) => (item.id === serverTrade.id ? serverTrade : item))
          ),
        });
        const db = await this.resolveDb(dbArg);
        if (db) {
          await db.trades.put(serverTrade).catch(() => undefined);
        }
        if (patch.status === "closed") {
          void accountsStore.syncWithServer({ db: dbArg });
        }
      }
    } catch {
      // Offline — keep local copy
    }
  }

  async syncWithServer(options?: {
    db?: WaleedTradingZoneLocalDb | null;
  }): Promise<JournalStoreState> {
    this.emit({ isSyncing: true, syncError: null });
    try {
      const res = await fetch("/api/v1/trades?limit=100", {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok) {
        this.emit({
          isSyncing: false,
          syncError: res.status === 401 ? null : `Sync failed (${res.status})`,
        });
        return this.state;
      }

      const json = (await res.json()) as { ok?: boolean; data?: unknown };
      const { tradesListResponseSchema } = await import("../schemas");
      const parsed = tradesListResponseSchema.safeParse(json?.data);
      if (!json?.ok || !parsed.success) {
        this.emit({ isSyncing: false, syncError: "Invalid trades payload" });
        return this.state;
      }

      const serverTrades = parsed.data.trades;
      const serverIds = new Set(serverTrades.map((t) => t.id));
      const localOnly = this.state.trades.filter((t) => !serverIds.has(t.id));

      for (const unsynced of localOnly) {
        await this.pushTradeCreateToServer(unsynced, options?.db);
        if (
          unsynced.status === "closed" &&
          unsynced.exitPrice !== null &&
          unsynced.exitPrice !== undefined
        ) {
          await this.pushTradeUpdateToServer(
            unsynced.id,
            { status: "closed", exitPrice: unsynced.exitPrice, fees: unsynced.fees },
            options?.db
          );
        } else if (unsynced.status !== "planned") {
          await this.pushTradeUpdateToServer(unsynced.id, { status: unsynced.status }, options?.db);
        }
      }

      const mergedMap = new Map<string, TradeRecord>();
      for (const item of [...serverTrades, ...this.state.trades]) {
        const prev = mergedMap.get(item.id);
        if (!prev || Date.parse(item.updatedAt) >= Date.parse(prev.updatedAt)) {
          mergedMap.set(item.id, item);
        }
      }

      const merged = sortTrades(Array.from(mergedMap.values()));
      const db = await this.resolveDb(options?.db);
      if (db) {
        await db.trades.bulkPut(merged).catch(() => undefined);
      }

      this.emit({
        trades: merged,
        hydratedFromDb: true,
        isSyncing: false,
        syncError: null,
      });
      return this.state;
    } catch {
      this.emit({ isSyncing: false, syncError: "Offline" });
      return this.state;
    }
  }

  resetForTesting(): void {
    this.hydratePromise = null;
    this.emit({
      trades: [],
      hydratedFromDb: false,
      isSyncing: false,
      syncError: null,
    });
  }
}

export const journalStore = new JournalClientStore();
