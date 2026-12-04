import type { WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import { getLocalDbAsync } from "@/core/storage/localDbAsync";
import type { RiskMode } from "@/modules/risk-calculator/engine";
import type { BalanceEvent, BalanceEventReason, TradingAccount } from "../types";

const KV_ACTIVE_ACCOUNT_KEY = "accounts:activeId";
const KV_LAST_SYNC_KEY = "accounts:lastSyncAt";

export interface AccountsStoreState {
  accounts: readonly TradingAccount[];
  archivedAccounts: readonly TradingAccount[];
  balanceEvents: readonly BalanceEvent[];
  activeAccountId: string | null;
  hydratedFromDb: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  syncError: string | null;
}

export interface CreateLocalAccountInput {
  id?: string;
  name: string;
  currency: string;
  balance: number;
  leverage: number;
  defaultRiskMode: RiskMode;
  defaultRiskValue: number;
  isDefault?: boolean;
  note?: string;
}

export interface UpdateLocalAccountPatch {
  name?: string;
  currency?: string;
  balance?: number;
  leverage?: number;
  defaultRiskMode?: RiskMode;
  defaultRiskValue?: number;
}

const INITIAL_STATE: AccountsStoreState = {
  accounts: [],
  archivedAccounts: [],
  balanceEvents: [],
  activeAccountId: null,
  hydratedFromDb: false,
  isSyncing: false,
  lastSyncedAt: null,
  syncError: null,
};

function roundMoney2(value: number): number {
  return Number(value.toFixed(2));
}

function sortAccounts(list: readonly TradingAccount[]): TradingAccount[] {
  return [...list].sort((a, b) => {
    if (a.isDefault !== b.isDefault) {
      return a.isDefault ? -1 : 1;
    }
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
}

function sortEvents(list: readonly BalanceEvent[]): BalanceEvent[] {
  return [...list].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function selectActiveAccount(state: AccountsStoreState): TradingAccount | null {
  if (state.accounts.length === 0) {
    return null;
  }
  if (state.activeAccountId) {
    const match = state.accounts.find((acc) => acc.id === state.activeAccountId);
    if (match) return match;
  }
  return state.accounts.find((acc) => acc.isDefault) ?? state.accounts[0] ?? null;
}

export class AccountsClientStore {
  private state: AccountsStoreState = { ...INITIAL_STATE };
  private readonly listeners = new Set<() => void>();
  private hydratePromise: Promise<AccountsStoreState> | null = null;
  private dirtyAccountIds = new Set<string>();
  private activeDirty = false;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;

  getSnapshot = (): AccountsStoreState => this.state;

  getActiveAccount = (): TradingAccount | null => selectActiveAccount(this.state);

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(patch: Partial<AccountsStoreState>): void {
    this.state = {
      ...this.state,
      ...patch,
    };
    for (const listener of this.listeners) {
      listener();
    }
  }

  private resolveDb(
    dbOverride?: WaleedTradingZoneLocalDb | null
  ): Promise<WaleedTradingZoneLocalDb | null> {
    return dbOverride === undefined ? getLocalDbAsync() : Promise.resolve(dbOverride);
  }

  async hydrateFromLocalDb(
    dbOverride?: WaleedTradingZoneLocalDb | null
  ): Promise<AccountsStoreState> {
    if (this.hydratePromise && !dbOverride) {
      return this.hydratePromise;
    }

    const work = (async (): Promise<AccountsStoreState> => {
      const db = await this.resolveDb(dbOverride);
      if (!db) {
        this.emit({ hydratedFromDb: true });
        return this.state;
      }

      try {
        const [dbAccounts, dbEvents, activeEntry, syncEntry] = await Promise.all([
          db.accounts.toArray(),
          db.balanceEvents.toArray(),
          db.kv.get(KV_ACTIVE_ACCOUNT_KEY),
          db.kv.get(KV_LAST_SYNC_KEY),
        ]);

        const mergedMap = new Map<string, TradingAccount>();
        for (const acc of dbAccounts) {
          mergedMap.set(acc.id, acc);
        }
        for (const dirtyId of this.dirtyAccountIds) {
          const inMemory =
            this.state.accounts.find((a) => a.id === dirtyId) ??
            this.state.archivedAccounts.find((a) => a.id === dirtyId);
          if (inMemory) {
            mergedMap.set(dirtyId, inMemory);
          }
        }

        const all = Array.from(mergedMap.values());
        const active = sortAccounts(all.filter((acc) => !acc.archivedAt));
        const archived = all.filter((acc) => Boolean(acc.archivedAt));

        const eventMap = new Map<string, BalanceEvent>(dbEvents.map((e) => [e.id, e]));
        for (const ev of this.state.balanceEvents) {
          if (!eventMap.has(ev.id)) {
            eventMap.set(ev.id, ev);
          }
        }

        const storedActiveId = typeof activeEntry?.value === "string" ? activeEntry.value : null;
        const resolvedActiveId = this.activeDirty
          ? this.state.activeAccountId
          : storedActiveId && active.some((a) => a.id === storedActiveId)
            ? storedActiveId
            : (active.find((a) => a.isDefault)?.id ?? active[0]?.id ?? null);

        const lastSyncedAt = typeof syncEntry?.value === "string" ? syncEntry.value : null;

        this.emit({
          accounts: active,
          archivedAccounts: archived,
          balanceEvents: sortEvents(Array.from(eventMap.values())),
          activeAccountId: resolvedActiveId,
          hydratedFromDb: true,
          lastSyncedAt: this.state.lastSyncedAt ?? lastSyncedAt,
        });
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

  async createAccount(
    input: CreateLocalAccountInput,
    options?: { db?: WaleedTradingZoneLocalDb | null; autoSync?: boolean }
  ): Promise<{ account: TradingAccount; balanceEvent: BalanceEvent }> {
    const nowIso = new Date().toISOString();
    const id = input.id ?? crypto.randomUUID();
    const balance = roundMoney2(input.balance);
    const shouldBeDefault = input.isDefault ?? true;

    const newAccount: TradingAccount = {
      id,
      name: input.name.trim(),
      currency: input.currency.trim().toUpperCase(),
      balance,
      leverage: Math.round(input.leverage),
      defaultRiskMode: input.defaultRiskMode,
      defaultRiskValue: input.defaultRiskValue,
      brokerProfileId: null,
      isDefault: shouldBeDefault,
      archivedAt: null,
      clientUpdatedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const openingEvent: BalanceEvent = {
      id: crypto.randomUUID(),
      tradingAccountId: id,
      delta: balance,
      balanceAfter: balance,
      reason: "deposit",
      tradeId: null,
      note: input.note?.trim() || "Initial balance",
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextAccounts = this.state.accounts.map((acc) => {
      if (shouldBeDefault && acc.isDefault) {
        this.dirtyAccountIds.add(acc.id);
        return { ...acc, isDefault: false, clientUpdatedAt: nowIso, updatedAt: nowIso };
      }
      return acc;
    });

    this.dirtyAccountIds.add(id);
    this.activeDirty = true;

    const updatedList = sortAccounts([...nextAccounts, newAccount]);
    const updatedEvents = sortEvents([openingEvent, ...this.state.balanceEvents]);

    this.emit({
      accounts: updatedList,
      balanceEvents: updatedEvents,
      activeAccountId: id,
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await Promise.all([
        db.accounts.bulkPut(updatedList),
        db.balanceEvents.put(openingEvent),
        db.kv.put({ key: KV_ACTIVE_ACCOUNT_KEY, value: id, updatedAt: nowIso }),
      ]).catch(() => undefined);
    }

    if (options?.autoSync !== false) {
      this.scheduleBackgroundSync(options?.db);
    }

    return { account: newAccount, balanceEvent: openingEvent };
  }

  async updateAccount(
    accountId: string,
    patch: UpdateLocalAccountPatch,
    options?: {
      db?: WaleedTradingZoneLocalDb | null;
      recordBalanceEvent?: boolean;
      reason?: BalanceEventReason;
      note?: string;
      autoSync?: boolean;
    }
  ): Promise<TradingAccount | null> {
    const existing = this.state.accounts.find((acc) => acc.id === accountId);
    if (!existing) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const prevBalance = roundMoney2(existing.balance);
    const nextBalance = patch.balance !== undefined ? roundMoney2(patch.balance) : prevBalance;
    const delta = roundMoney2(nextBalance - prevBalance);

    const updatedAccount: TradingAccount = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.currency !== undefined ? { currency: patch.currency.trim().toUpperCase() } : {}),
      ...(patch.balance !== undefined ? { balance: nextBalance } : {}),
      ...(patch.leverage !== undefined ? { leverage: Math.round(patch.leverage) } : {}),
      ...(patch.defaultRiskMode !== undefined ? { defaultRiskMode: patch.defaultRiskMode } : {}),
      ...(patch.defaultRiskValue !== undefined ? { defaultRiskValue: patch.defaultRiskValue } : {}),
      clientUpdatedAt: nowIso,
      updatedAt: nowIso,
    };

    let createdEvent: BalanceEvent | null = null;
    if (options?.recordBalanceEvent !== false && delta !== 0) {
      const reason: BalanceEventReason = options?.reason ?? (delta > 0 ? "deposit" : "adjustment");
      createdEvent = {
        id: crypto.randomUUID(),
        tradingAccountId: accountId,
        delta,
        balanceAfter: nextBalance,
        reason,
        tradeId: null,
        note: options?.note ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    this.dirtyAccountIds.add(accountId);
    const updatedList = sortAccounts(
      this.state.accounts.map((acc) => (acc.id === accountId ? updatedAccount : acc))
    );
    const updatedEvents = createdEvent
      ? sortEvents([createdEvent, ...this.state.balanceEvents])
      : this.state.balanceEvents;

    this.emit({
      accounts: updatedList,
      balanceEvents: updatedEvents,
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await Promise.all([
        db.accounts.put(updatedAccount),
        ...(createdEvent ? [db.balanceEvents.put(createdEvent)] : []),
      ]).catch(() => undefined);
    }

    if (options?.autoSync !== false) {
      this.scheduleBackgroundSync(options?.db);
    }

    return updatedAccount;
  }

  async recordBalanceChange(
    accountId: string,
    delta: number,
    reason: BalanceEventReason,
    note?: string,
    options?: {
      id?: string;
      db?: WaleedTradingZoneLocalDb | null;
      autoSync?: boolean;
      tradeId?: string | null;
    }
  ): Promise<{ account: TradingAccount; balanceEvent: BalanceEvent } | null> {
    const existing = this.state.accounts.find((acc) => acc.id === accountId);
    if (!existing) {
      return null;
    }

    const roundedDelta = roundMoney2(delta);
    if (roundedDelta === 0) {
      return null;
    }

    const nextBalance = roundMoney2(existing.balance + roundedDelta);
    if (nextBalance <= 0) {
      throw new Error("Account balance must remain greater than 0");
    }

    const nowIso = new Date().toISOString();
    const updatedAccount: TradingAccount = {
      ...existing,
      balance: nextBalance,
      clientUpdatedAt: nowIso,
      updatedAt: nowIso,
    };

    const balanceEvent: BalanceEvent = {
      id: options?.id ?? crypto.randomUUID(),
      tradingAccountId: accountId,
      delta: roundedDelta,
      balanceAfter: nextBalance,
      reason,
      tradeId: options?.tradeId ?? null,
      note: note?.trim() || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.dirtyAccountIds.add(accountId);
    this.emit({
      accounts: sortAccounts(
        this.state.accounts.map((acc) => (acc.id === accountId ? updatedAccount : acc))
      ),
      balanceEvents: sortEvents([balanceEvent, ...this.state.balanceEvents]),
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await Promise.all([
        db.accounts.put(updatedAccount),
        db.balanceEvents.put(balanceEvent),
      ]).catch(() => undefined);
    }

    if (options?.autoSync !== false) {
      this.scheduleBackgroundSync(options?.db);
    }

    return { account: updatedAccount, balanceEvent };
  }

  async commitBalanceAuditEvent(
    accountId: string,
    previousBalance: number,
    newBalance: number,
    reason: BalanceEventReason = "adjustment",
    note = "Inline calculator balance update",
    options?: { db?: WaleedTradingZoneLocalDb | null; autoSync?: boolean }
  ): Promise<BalanceEvent | null> {
    const existing = this.state.accounts.find((acc) => acc.id === accountId);
    if (!existing) {
      return null;
    }

    const roundedPrev = roundMoney2(previousBalance);
    const roundedNext = roundMoney2(newBalance);
    const delta = roundMoney2(roundedNext - roundedPrev);
    if (delta === 0 || roundedNext <= 0) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const updatedAccount: TradingAccount = {
      ...existing,
      balance: roundedNext,
      clientUpdatedAt: nowIso,
      updatedAt: nowIso,
    };

    const balanceEvent: BalanceEvent = {
      id: crypto.randomUUID(),
      tradingAccountId: accountId,
      delta,
      balanceAfter: roundedNext,
      reason,
      tradeId: null,
      note,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.dirtyAccountIds.add(accountId);
    this.emit({
      accounts: sortAccounts(
        this.state.accounts.map((acc) => (acc.id === accountId ? updatedAccount : acc))
      ),
      balanceEvents: sortEvents([balanceEvent, ...this.state.balanceEvents]),
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await Promise.all([
        db.accounts.put(updatedAccount),
        db.balanceEvents.put(balanceEvent),
      ]).catch(() => undefined);
    }

    if (options?.autoSync !== false) {
      this.scheduleBackgroundSync(options?.db);
    }

    return balanceEvent;
  }

  async setActiveAccount(
    accountId: string,
    options?: { db?: WaleedTradingZoneLocalDb | null; autoSync?: boolean }
  ): Promise<TradingAccount | null> {
    const target = this.state.accounts.find((acc) => acc.id === accountId);
    if (!target) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const updatedList = sortAccounts(
      this.state.accounts.map((acc) => {
        const shouldBeDefault = acc.id === accountId;
        if (acc.isDefault !== shouldBeDefault) {
          this.dirtyAccountIds.add(acc.id);
          return {
            ...acc,
            isDefault: shouldBeDefault,
            clientUpdatedAt: nowIso,
            updatedAt: nowIso,
          };
        }
        return acc;
      })
    );

    this.activeDirty = true;
    this.emit({
      accounts: updatedList,
      activeAccountId: accountId,
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await Promise.all([
        db.accounts.bulkPut(updatedList),
        db.kv.put({ key: KV_ACTIVE_ACCOUNT_KEY, value: accountId, updatedAt: nowIso }),
      ]).catch(() => undefined);
    }

    if (options?.autoSync !== false) {
      this.scheduleBackgroundSync(options?.db);
    }

    return updatedList.find((acc) => acc.id === accountId) ?? null;
  }

  async archiveAccount(
    accountId: string,
    options?: { db?: WaleedTradingZoneLocalDb | null; autoSync?: boolean }
  ): Promise<void> {
    const target = this.state.accounts.find((acc) => acc.id === accountId);
    if (!target) {
      return;
    }

    const nowIso = new Date().toISOString();
    const archivedItem: TradingAccount = {
      ...target,
      isDefault: false,
      archivedAt: nowIso,
      clientUpdatedAt: nowIso,
      updatedAt: nowIso,
    };

    const remaining = this.state.accounts.filter((acc) => acc.id !== accountId);
    let nextActiveId = this.state.activeAccountId === accountId ? null : this.state.activeAccountId;
    const adjustedRemaining = remaining.map((acc, index) => {
      if (target.isDefault && index === 0 && !acc.isDefault) {
        this.dirtyAccountIds.add(acc.id);
        return { ...acc, isDefault: true, clientUpdatedAt: nowIso, updatedAt: nowIso };
      }
      return acc;
    });

    if (!nextActiveId && adjustedRemaining[0]) {
      nextActiveId = adjustedRemaining[0].id;
    }

    this.dirtyAccountIds.add(accountId);
    this.activeDirty = true;

    this.emit({
      accounts: sortAccounts(adjustedRemaining),
      archivedAccounts: [...this.state.archivedAccounts, archivedItem],
      activeAccountId: nextActiveId,
    });

    const db = await this.resolveDb(options?.db);
    if (db) {
      await Promise.all([
        db.accounts.put(archivedItem),
        db.accounts.bulkPut(adjustedRemaining),
        db.kv.put({ key: KV_ACTIVE_ACCOUNT_KEY, value: nextActiveId, updatedAt: nowIso }),
      ]).catch(() => undefined);
    }

    if (options?.autoSync !== false) {
      this.scheduleBackgroundSync(options?.db);
    }
  }

  private scheduleBackgroundSync(dbOverride?: WaleedTradingZoneLocalDb | null): void {
    if (typeof fetch !== "function" || dbOverride) {
      return;
    }
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
    }
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      void this.syncWithServer();
    }, 600);
  }

  async syncWithServer(options?: {
    fetchImpl?: typeof fetch;
    db?: WaleedTradingZoneLocalDb | null;
  }): Promise<{ synced: boolean; unauthenticated?: boolean; error?: string }> {
    const fetchFn = options?.fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);
    if (!fetchFn) {
      return { synced: false, error: "Fetch unavailable" };
    }

    const db = await this.resolveDb(options?.db);
    this.emit({ isSyncing: true, syncError: null });

    try {
      const response = await fetchFn("/api/v1/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accounts: [...this.state.accounts, ...this.state.archivedAccounts],
          balanceEvents: this.state.balanceEvents,
          lastSyncAt: this.state.lastSyncedAt,
        }),
      });

      if (response.status === 401) {
        this.emit({ isSyncing: false, syncError: null });
        return { synced: false, unauthenticated: true };
      }

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok || !payload || typeof payload !== "object" || !("data" in payload)) {
        throw new Error(`Sync failed with HTTP ${response.status}`);
      }

      const { syncResponseSchema } = await import("../schemas");
      const parsed = syncResponseSchema.safeParse((payload as { data: unknown }).data);
      if (!parsed.success) {
        throw new Error("Invalid sync response from server");
      }

      const serverActive = sortAccounts(parsed.data.accounts.filter((a) => !a.archivedAt));
      const serverArchived = parsed.data.accounts.filter((a) => Boolean(a.archivedAt));
      const serverEvents = sortEvents(parsed.data.balanceEvents);
      const nextActiveId =
        this.state.activeAccountId && serverActive.some((a) => a.id === this.state.activeAccountId)
          ? this.state.activeAccountId
          : (serverActive.find((a) => a.isDefault)?.id ?? serverActive[0]?.id ?? null);

      this.dirtyAccountIds.clear();

      this.emit({
        accounts: serverActive,
        archivedAccounts: serverArchived,
        balanceEvents: serverEvents,
        activeAccountId: nextActiveId,
        isSyncing: false,
        lastSyncedAt: parsed.data.syncedAt,
        syncError: null,
      });

      if (db) {
        await Promise.all([
          db.accounts.clear().then(() => db.accounts.bulkPut([...serverActive, ...serverArchived])),
          db.balanceEvents.clear().then(() => db.balanceEvents.bulkPut(serverEvents)),
          db.kv.put({
            key: KV_LAST_SYNC_KEY,
            value: parsed.data.syncedAt,
            updatedAt: new Date().toISOString(),
          }),
          db.kv.put({
            key: KV_ACTIVE_ACCOUNT_KEY,
            value: nextActiveId,
            updatedAt: new Date().toISOString(),
          }),
        ]).catch(() => undefined);
      }

      return { synced: true };
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Sync failed";
      this.emit({ isSyncing: false, syncError: msg });
      return { synced: false, error: msg };
    }
  }

  resetForTests(): void {
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
    this.state = { ...INITIAL_STATE };
    this.hydratePromise = null;
    this.dirtyAccountIds.clear();
    this.activeDirty = false;
  }
}

export const accountsStore = new AccountsClientStore();
