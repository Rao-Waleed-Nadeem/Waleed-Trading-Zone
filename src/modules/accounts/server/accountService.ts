import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { type AppDatabase, getDb } from "@/core/db/client";
import { balanceEvents, tradingAccounts } from "@/core/db/schema/accounts";
import { ForbiddenError, InternalError, NotFoundError } from "@/core/http/errors";
import type { CreateAccountBody, SyncBody, UpdateAccountBody } from "../schemas";
import type { BalanceEvent, BalanceEventReason, TradingAccount } from "../types";

type TradingAccountRow = typeof tradingAccounts.$inferSelect;
type BalanceEventRow = typeof balanceEvents.$inferSelect;

export function mapAccountRow(row: TradingAccountRow): TradingAccount {
  return {
    id: row.id,
    name: row.name,
    currency: row.currency.trim().toUpperCase(),
    balance: Number(row.balance),
    leverage: row.leverage,
    defaultRiskMode: row.defaultRiskMode,
    defaultRiskValue: Number(row.defaultRiskValue),
    brokerProfileId: row.brokerProfileId ?? null,
    isDefault: row.isDefault,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    clientUpdatedAt: row.clientUpdatedAt ? row.clientUpdatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapBalanceEventRow(row: BalanceEventRow): BalanceEvent {
  return {
    id: row.id,
    tradingAccountId: row.tradingAccountId,
    delta: Number(row.delta),
    balanceAfter: Number(row.balanceAfter),
    reason: row.reason,
    tradeId: row.tradeId ?? null,
    note: row.note ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function roundMoney2(value: number): number {
  return Number(value.toFixed(2));
}

function resolveEffectiveTimestampMs(account: {
  clientUpdatedAt?: string | null;
  updatedAt: string;
}): number {
  const candidate = account.clientUpdatedAt ?? account.updatedAt;
  const ms = Date.parse(candidate);
  return Number.isFinite(ms) ? ms : 0;
}

function requireDb(dbArg?: AppDatabase | null): AppDatabase {
  const db = dbArg === undefined ? getDb() : dbArg;
  if (!db) {
    throw new InternalError("Database is not configured");
  }
  return db;
}

export async function listAccountsForUser(
  userId: string,
  dbArg?: AppDatabase | null
): Promise<{ accounts: TradingAccount[]; balanceEvents: BalanceEvent[] }> {
  const db = requireDb(dbArg);
  const rows = await db
    .select()
    .from(tradingAccounts)
    .where(and(eq(tradingAccounts.userId, userId), isNull(tradingAccounts.archivedAt)))
    .orderBy(desc(tradingAccounts.isDefault), desc(tradingAccounts.updatedAt));

  const accounts = rows.map(mapAccountRow);
  if (accounts.length === 0) {
    return { accounts: [], balanceEvents: [] };
  }

  const eventRows = await db
    .select()
    .from(balanceEvents)
    .where(
      inArray(
        balanceEvents.tradingAccountId,
        accounts.map((item) => item.id)
      )
    )
    .orderBy(desc(balanceEvents.createdAt))
    .limit(200);

  return {
    accounts,
    balanceEvents: eventRows.map(mapBalanceEventRow),
  };
}

export async function createAccountForUser(
  userId: string,
  input: CreateAccountBody,
  dbArg?: AppDatabase | null
): Promise<{ account: TradingAccount; balanceEvent: BalanceEvent }> {
  const db = requireDb(dbArg);
  const now = new Date();
  const balance = roundMoney2(input.balance);

  const existingActive = await db
    .select({ id: tradingAccounts.id })
    .from(tradingAccounts)
    .where(and(eq(tradingAccounts.userId, userId), isNull(tradingAccounts.archivedAt)));

  const shouldBeDefault = input.isDefault ?? existingActive.length === 0;
  if (shouldBeDefault && existingActive.length > 0) {
    await db
      .update(tradingAccounts)
      .set({ isDefault: false, updatedAt: now })
      .where(and(eq(tradingAccounts.userId, userId), eq(tradingAccounts.isDefault, true)));
  }

  const accountId = input.id ?? crypto.randomUUID();
  const [insertedAccount] = await db
    .insert(tradingAccounts)
    .values({
      id: accountId,
      userId,
      name: input.name.trim(),
      currency: input.currency.trim().toUpperCase(),
      balance: balance.toFixed(2),
      leverage: input.leverage,
      defaultRiskMode: input.defaultRiskMode,
      defaultRiskValue: input.defaultRiskValue.toString(),
      isDefault: shouldBeDefault,
      clientUpdatedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const [insertedEvent] = await db
    .insert(balanceEvents)
    .values({
      id: crypto.randomUUID(),
      tradingAccountId: accountId,
      delta: balance.toFixed(2),
      balanceAfter: balance.toFixed(2),
      reason: "deposit",
      note: input.note ?? "Initial balance",
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return {
    account: mapAccountRow(insertedAccount!),
    balanceEvent: mapBalanceEventRow(insertedEvent!),
  };
}

export async function updateAccountForUser(
  userId: string,
  accountId: string,
  input: UpdateAccountBody,
  dbArg?: AppDatabase | null
): Promise<{ account: TradingAccount; balanceEvent: BalanceEvent | null }> {
  const db = requireDb(dbArg);
  const [existing] = await db
    .select()
    .from(tradingAccounts)
    .where(
      and(
        eq(tradingAccounts.id, accountId),
        eq(tradingAccounts.userId, userId),
        isNull(tradingAccounts.archivedAt)
      )
    )
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Trading account not found");
  }

  const now = new Date();
  if (input.isDefault === true && !existing.isDefault) {
    await db
      .update(tradingAccounts)
      .set({ isDefault: false, updatedAt: now })
      .where(and(eq(tradingAccounts.userId, userId), eq(tradingAccounts.isDefault, true)));
  }

  const prevBalance = roundMoney2(Number(existing.balance));
  const nextBalance = input.balance !== undefined ? roundMoney2(input.balance) : prevBalance;
  const delta = roundMoney2(nextBalance - prevBalance);

  const nextRiskMode = input.defaultRiskMode ?? existing.defaultRiskMode;
  const nextRiskValue = input.defaultRiskValue ?? Number(existing.defaultRiskValue);

  const clientUpdatedAt =
    input.clientUpdatedAt && !Number.isNaN(Date.parse(input.clientUpdatedAt))
      ? new Date(input.clientUpdatedAt)
      : now;

  const [updated] = await db
    .update(tradingAccounts)
    .set({
      name: input.name !== undefined ? input.name.trim() : existing.name,
      currency:
        input.currency !== undefined ? input.currency.trim().toUpperCase() : existing.currency,
      balance: nextBalance.toFixed(2),
      leverage: input.leverage ?? existing.leverage,
      defaultRiskMode: nextRiskMode,
      defaultRiskValue: nextRiskValue.toString(),
      isDefault: input.isDefault ?? existing.isDefault,
      clientUpdatedAt,
      updatedAt: now,
    })
    .where(and(eq(tradingAccounts.id, accountId), eq(tradingAccounts.userId, userId)))
    .returning();

  let createdEvent: BalanceEvent | null = null;
  if (delta !== 0) {
    const reason: BalanceEventReason =
      input.balanceEventReason ?? (delta > 0 ? "deposit" : "adjustment");
    const [insertedEvent] = await db
      .insert(balanceEvents)
      .values({
        id: crypto.randomUUID(),
        tradingAccountId: accountId,
        delta: delta.toFixed(2),
        balanceAfter: nextBalance.toFixed(2),
        reason,
        note: input.balanceNote ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    createdEvent = insertedEvent ? mapBalanceEventRow(insertedEvent) : null;
  }

  return {
    account: mapAccountRow(updated!),
    balanceEvent: createdEvent,
  };
}

export async function archiveAccountForUser(
  userId: string,
  accountId: string,
  dbArg?: AppDatabase | null
): Promise<{ archivedId: string }> {
  const db = requireDb(dbArg);
  const [existing] = await db
    .select()
    .from(tradingAccounts)
    .where(
      and(
        eq(tradingAccounts.id, accountId),
        eq(tradingAccounts.userId, userId),
        isNull(tradingAccounts.archivedAt)
      )
    )
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Trading account not found");
  }

  const now = new Date();
  await db
    .update(tradingAccounts)
    .set({ archivedAt: now, isDefault: false, clientUpdatedAt: now, updatedAt: now })
    .where(and(eq(tradingAccounts.id, accountId), eq(tradingAccounts.userId, userId)));

  if (existing.isDefault) {
    const [replacement] = await db
      .select({ id: tradingAccounts.id })
      .from(tradingAccounts)
      .where(and(eq(tradingAccounts.userId, userId), isNull(tradingAccounts.archivedAt)))
      .orderBy(desc(tradingAccounts.updatedAt))
      .limit(1);

    if (replacement) {
      await db
        .update(tradingAccounts)
        .set({ isDefault: true, updatedAt: now })
        .where(eq(tradingAccounts.id, replacement.id));
    }
  }

  return { archivedId: accountId };
}

export interface LwwMergePlan {
  toInsert: TradingAccount[];
  toUpdate: TradingAccount[];
  resolvedDefaultId: string | null;
}

/**
 * Pure last-write-wins merge planner for account sync across devices.
 * Exported for deterministic unit tests without hitting Postgres.
 */
export function planAccountLwwMerge(
  incomingAccounts: readonly TradingAccount[],
  existingUserAccounts: readonly TradingAccount[]
): LwwMergePlan {
  const existingById = new Map(existingUserAccounts.map((acc) => [acc.id, acc]));
  const toInsert: TradingAccount[] = [];
  const toUpdate: TradingAccount[] = [];
  const combinedById = new Map<string, TradingAccount>(existingById);

  for (const incoming of incomingAccounts) {
    const existing = existingById.get(incoming.id);
    if (!existing) {
      toInsert.push(incoming);
      combinedById.set(incoming.id, incoming);
      continue;
    }

    const incomingTs = resolveEffectiveTimestampMs(incoming);
    const existingTs = resolveEffectiveTimestampMs(existing);
    if (incomingTs > existingTs) {
      toUpdate.push(incoming);
      combinedById.set(incoming.id, incoming);
    }
  }

  const active = Array.from(combinedById.values()).filter((acc) => !acc.archivedAt);
  let resolvedDefaultId: string | null = null;
  if (active.length > 0) {
    const defaults = active
      .filter((acc) => acc.isDefault)
      .sort((a, b) => resolveEffectiveTimestampMs(b) - resolveEffectiveTimestampMs(a));
    if (defaults[0]) {
      resolvedDefaultId = defaults[0].id;
    } else {
      const sorted = [...active].sort(
        (a, b) => resolveEffectiveTimestampMs(b) - resolveEffectiveTimestampMs(a)
      );
      resolvedDefaultId = sorted[0]?.id ?? null;
    }
  }

  return { toInsert, toUpdate, resolvedDefaultId };
}

export async function syncUserData(
  userId: string,
  payload: SyncBody,
  dbArg?: AppDatabase | null
): Promise<{ accounts: TradingAccount[]; balanceEvents: BalanceEvent[]; syncedAt: string }> {
  const db = requireDb(dbArg);
  const now = new Date();

  const existingRows = await db
    .select()
    .from(tradingAccounts)
    .where(eq(tradingAccounts.userId, userId));
  const existingAccounts = existingRows.map(mapAccountRow);

  const incomingIds = payload.accounts.map((acc) => acc.id);
  if (incomingIds.length > 0) {
    const matchingAnyOwner = await db
      .select({ id: tradingAccounts.id, userId: tradingAccounts.userId })
      .from(tradingAccounts)
      .where(inArray(tradingAccounts.id, incomingIds));

    const foreignRow = matchingAnyOwner.find((row) => row.userId !== userId);
    if (foreignRow) {
      throw new ForbiddenError(`Account ID ${foreignRow.id} belongs to another user`);
    }
  }

  const plan = planAccountLwwMerge(payload.accounts, existingAccounts);

  for (const acc of plan.toInsert) {
    await db.insert(tradingAccounts).values({
      id: acc.id,
      userId,
      name: acc.name,
      currency: acc.currency.toUpperCase(),
      balance: roundMoney2(acc.balance).toFixed(2),
      leverage: acc.leverage,
      defaultRiskMode: acc.defaultRiskMode,
      defaultRiskValue: acc.defaultRiskValue.toString(),
      brokerProfileId: acc.brokerProfileId ?? null,
      isDefault: acc.id === plan.resolvedDefaultId,
      archivedAt: acc.archivedAt ? new Date(acc.archivedAt) : null,
      clientUpdatedAt: acc.clientUpdatedAt
        ? new Date(acc.clientUpdatedAt)
        : new Date(acc.updatedAt),
      createdAt: new Date(acc.createdAt),
      updatedAt: now,
    });
  }

  for (const acc of plan.toUpdate) {
    await db
      .update(tradingAccounts)
      .set({
        name: acc.name,
        currency: acc.currency.toUpperCase(),
        balance: roundMoney2(acc.balance).toFixed(2),
        leverage: acc.leverage,
        defaultRiskMode: acc.defaultRiskMode,
        defaultRiskValue: acc.defaultRiskValue.toString(),
        brokerProfileId: acc.brokerProfileId ?? null,
        isDefault: acc.id === plan.resolvedDefaultId,
        archivedAt: acc.archivedAt ? new Date(acc.archivedAt) : null,
        clientUpdatedAt: acc.clientUpdatedAt
          ? new Date(acc.clientUpdatedAt)
          : new Date(acc.updatedAt),
        updatedAt: now,
      })
      .where(and(eq(tradingAccounts.id, acc.id), eq(tradingAccounts.userId, userId)));
  }

  // Ensure server-side existing rows respect resolvedDefaultId when multiple defaults exist
  if (plan.resolvedDefaultId) {
    const ownedRowsNow = await db
      .select({ id: tradingAccounts.id, isDefault: tradingAccounts.isDefault })
      .from(tradingAccounts)
      .where(and(eq(tradingAccounts.userId, userId), isNull(tradingAccounts.archivedAt)));

    for (const row of ownedRowsNow) {
      const shouldDefault = row.id === plan.resolvedDefaultId;
      if (row.isDefault !== shouldDefault) {
        await db
          .update(tradingAccounts)
          .set({ isDefault: shouldDefault, updatedAt: now })
          .where(eq(tradingAccounts.id, row.id));
      }
    }
  }

  const finalOwnedRows = await db
    .select()
    .from(tradingAccounts)
    .where(and(eq(tradingAccounts.userId, userId), isNull(tradingAccounts.archivedAt)))
    .orderBy(desc(tradingAccounts.isDefault), desc(tradingAccounts.updatedAt));

  const ownedAccountIds = new Set(finalOwnedRows.map((r) => r.id));

  for (const ev of payload.balanceEvents) {
    if (!ownedAccountIds.has(ev.tradingAccountId)) {
      continue;
    }
    await db
      .insert(balanceEvents)
      .values({
        id: ev.id,
        tradingAccountId: ev.tradingAccountId,
        delta: roundMoney2(ev.delta).toFixed(2),
        balanceAfter: roundMoney2(ev.balanceAfter).toFixed(2),
        reason: ev.reason,
        tradeId: ev.tradeId ?? null,
        note: ev.note ?? null,
        createdAt: new Date(ev.createdAt),
        updatedAt: new Date(ev.updatedAt),
      })
      .onConflictDoNothing();
  }

  const finalEvents =
    ownedAccountIds.size > 0
      ? await db
          .select()
          .from(balanceEvents)
          .where(inArray(balanceEvents.tradingAccountId, Array.from(ownedAccountIds)))
          .orderBy(desc(balanceEvents.createdAt))
          .limit(200)
      : [];

  return {
    accounts: finalOwnedRows.map(mapAccountRow),
    balanceEvents: finalEvents.map(mapBalanceEventRow),
    syncedAt: now.toISOString(),
  };
}
