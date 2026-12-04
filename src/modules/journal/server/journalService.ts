import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { type AppDatabase, getDb } from "@/core/db/client";
import { balanceEvents, tradingAccounts } from "@/core/db/schema/accounts";
import { instruments } from "@/core/db/schema/instruments";
import { trades } from "@/core/db/schema/journal";
import { appEventBus } from "@/core/events/bus";
import { ForbiddenError, InternalError, NotFoundError, ValidationError } from "@/core/http/errors";
import { mapAccountRow, mapBalanceEventRow } from "@/modules/accounts/server/accountService";
import type { BalanceEvent, TradingAccount } from "@/modules/accounts/types";
import { BUNDLED_SEED_INSTRUMENTS } from "@/modules/instruments/seed";
import { computeTradePnlFromSnapshot } from "../pnl";
import type { CreateTradeBody, UpdateTradeBody } from "../schemas";
import type { TradeCalcSnapshot, TradeRecord, TradeStatus } from "../types";

type TradeRow = typeof trades.$inferSelect;
type AccountRow = typeof tradingAccounts.$inferSelect;
type InstrumentRow = typeof instruments.$inferSelect;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireDb(dbArg?: AppDatabase | null): AppDatabase {
  const db = dbArg === undefined ? getDb() : dbArg;
  if (!db) {
    throw new InternalError("Database is not configured");
  }
  return db;
}

function roundMoney2(value: number): number {
  return Number(value.toFixed(2));
}

export function mapTradeRow(
  row: TradeRow,
  joined: { symbol: string; accountName: string; accountCcy: string }
): TradeRecord {
  const snapshot = row.calcSnapshot as unknown as TradeCalcSnapshot;
  return {
    id: row.id,
    tradingAccountId: row.tradingAccountId,
    instrumentId: row.instrumentId,
    symbol: joined.symbol.toUpperCase(),
    accountCcy: joined.accountCcy.trim().toUpperCase(),
    accountName: joined.accountName,
    direction: row.direction,
    status: row.status,
    entry: Number(row.entry),
    sl: Number(row.sl),
    tp: Number(row.tp),
    lots: Number(row.lots),
    riskAmount: Number(row.riskAmount),
    riskPercent: Number(row.riskPercent),
    rr: Number(row.rr),
    plannedAt: row.plannedAt.toISOString(),
    openedAt: row.openedAt ? row.openedAt.toISOString() : null,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    exitPrice: row.exitPrice !== null ? Number(row.exitPrice) : null,
    pnl: row.pnl !== null ? Number(row.pnl) : null,
    fees: Number(row.fees),
    setup: row.setup ?? null,
    notes: row.notes ?? null,
    screenshots: Array.isArray(row.screenshots) ? row.screenshots : [],
    calcSnapshot: snapshot,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function resolveInstrumentForTrade(
  db: AppDatabase,
  userId: string,
  symbol: string,
  instrumentId?: string
): Promise<InstrumentRow> {
  if (instrumentId && UUID_REGEX.test(instrumentId.trim())) {
    const [byId] = await db
      .select()
      .from(instruments)
      .where(
        and(
          eq(instruments.id, instrumentId.trim()),
          isNull(instruments.deletedAt),
          or(isNull(instruments.createdBy), eq(instruments.createdBy, userId))
        )
      )
      .limit(1);
    if (byId) {
      return byId;
    }
  }

  const cleanSymbol = symbol.trim().toUpperCase();
  const [bySymbol] = await db
    .select()
    .from(instruments)
    .where(
      and(
        sql`upper(${instruments.symbol}) = ${cleanSymbol}`,
        isNull(instruments.deletedAt),
        or(isNull(instruments.createdBy), eq(instruments.createdBy, userId))
      )
    )
    .orderBy(desc(instruments.createdBy))
    .limit(1);

  if (bySymbol) {
    return bySymbol;
  }

  const seed = BUNDLED_SEED_INSTRUMENTS.find((item) => item.symbol.toUpperCase() === cleanSymbol);
  if (!seed) {
    throw new NotFoundError(`Instrument ${cleanSymbol} not found`);
  }

  const [created] = await db
    .insert(instruments)
    .values({
      symbol: seed.symbol.toUpperCase(),
      name: seed.name,
      assetClass: seed.assetClass,
      baseCcy: seed.baseCcy ?? null,
      quoteCcy: seed.quoteCcy.toUpperCase(),
      contractSize: String(seed.contractSize),
      pipSize: String(seed.pipSize),
      digits: seed.digits,
      volumeMin: String(seed.volumeMin),
      volumeStep: String(seed.volumeStep),
      volumeMax: String(seed.volumeMax),
      leverageCap: seed.leverageCap ?? null,
      yahooSymbol: seed.yahooSymbol ?? null,
      binanceSymbol: seed.binanceSymbol ?? null,
      source: seed.source,
      verified: seed.verified,
      createdBy: null,
    })
    .returning();

  if (!created) {
    throw new InternalError(`Failed to provision instrument ${cleanSymbol}`);
  }
  return created;
}

async function resolveAccountForTrade(
  db: AppDatabase,
  userId: string,
  body: CreateTradeBody
): Promise<AccountRow> {
  if (body.tradingAccountId) {
    const [acc] = await db
      .select()
      .from(tradingAccounts)
      .where(and(eq(tradingAccounts.id, body.tradingAccountId), isNull(tradingAccounts.archivedAt)))
      .limit(1);
    if (!acc) {
      throw new NotFoundError("Trading account not found");
    }
    if (acc.userId !== userId) {
      throw new ForbiddenError("You do not have permission to use this trading account");
    }
    return acc;
  }

  const [existingDefault] = await db
    .select()
    .from(tradingAccounts)
    .where(and(eq(tradingAccounts.userId, userId), isNull(tradingAccounts.archivedAt)))
    .orderBy(desc(tradingAccounts.isDefault), desc(tradingAccounts.updatedAt))
    .limit(1);

  if (existingDefault) {
    return existingDefault;
  }

  const now = new Date();
  const [createdAccount] = await db
    .insert(tradingAccounts)
    .values({
      id: crypto.randomUUID(),
      userId,
      name: body.calcSnapshot.accountName || "Quick Trading Account",
      currency: body.calcSnapshot.accountCcy,
      balance: roundMoney2(body.calcSnapshot.balanceAtPlan).toFixed(2),
      leverage: body.calcSnapshot.leverage,
      defaultRiskMode: body.calcSnapshot.riskMode,
      defaultRiskValue: String(body.calcSnapshot.riskValue),
      isDefault: true,
      clientUpdatedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!createdAccount) {
    throw new InternalError("Failed to provision trading account for trade plan");
  }

  await db.insert(balanceEvents).values({
    id: crypto.randomUUID(),
    tradingAccountId: createdAccount.id,
    delta: roundMoney2(body.calcSnapshot.balanceAtPlan).toFixed(2),
    balanceAfter: roundMoney2(body.calcSnapshot.balanceAtPlan).toFixed(2),
    reason: "deposit",
    note: "Initial account balance from trade plan",
    createdAt: now,
    updatedAt: now,
  });

  return createdAccount;
}

export async function listTradesForUser(
  userId: string,
  query: { status?: TradeStatus; limit: number },
  dbArg?: AppDatabase | null
): Promise<{ trades: TradeRecord[] }> {
  const db = requireDb(dbArg);
  const whereClause = query.status
    ? and(eq(trades.userId, userId), eq(trades.status, query.status))
    : eq(trades.userId, userId);

  const rows = await db
    .select({
      trade: trades,
      symbol: instruments.symbol,
      accountName: tradingAccounts.name,
      accountCcy: tradingAccounts.currency,
    })
    .from(trades)
    .innerJoin(instruments, eq(trades.instrumentId, instruments.id))
    .innerJoin(tradingAccounts, eq(trades.tradingAccountId, tradingAccounts.id))
    .where(whereClause)
    .orderBy(desc(trades.plannedAt))
    .limit(query.limit);

  return {
    trades: rows.map((entry) =>
      mapTradeRow(entry.trade, {
        symbol: entry.symbol,
        accountName: entry.accountName,
        accountCcy: entry.accountCcy,
      })
    ),
  };
}

export async function createPlannedTradeForUser(
  userId: string,
  body: CreateTradeBody,
  dbArg?: AppDatabase | null
): Promise<{ trade: TradeRecord }> {
  const db = requireDb(dbArg);

  const account = await resolveAccountForTrade(db, userId, body);
  const instrument = await resolveInstrumentForTrade(db, userId, body.symbol, body.instrumentId);

  const now = new Date();
  const [created] = await db
    .insert(trades)
    .values({
      ...(body.id ? { id: body.id } : {}),
      userId,
      tradingAccountId: account.id,
      instrumentId: instrument.id,
      direction: body.direction,
      status: "planned",
      entry: String(body.entry),
      sl: String(body.sl),
      tp: String(body.tp),
      lots: String(body.lots),
      riskAmount: roundMoney2(body.riskAmount).toFixed(2),
      riskPercent: body.riskPercent.toFixed(4),
      rr: body.rr.toFixed(4),
      plannedAt: now,
      setup: body.setup ?? null,
      notes: body.notes ?? null,
      screenshots: [],
      calcSnapshot: body.calcSnapshot as unknown as Record<string, unknown>,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!created) {
    throw new InternalError("Failed to create planned trade");
  }

  const mapped = mapTradeRow(created, {
    symbol: instrument.symbol,
    accountName: account.name,
    accountCcy: account.currency,
  });

  appEventBus.emit("trade.planned", {
    tradeId: mapped.id,
    userId,
    tradingAccountId: mapped.tradingAccountId,
    symbol: mapped.symbol,
    direction: mapped.direction,
    lots: mapped.lots,
  });

  return { trade: mapped };
}

export async function updateTradeForUser(
  userId: string,
  tradeId: string,
  body: UpdateTradeBody,
  dbArg?: AppDatabase | null
): Promise<{
  trade: TradeRecord;
  account: TradingAccount | null;
  balanceEvent: BalanceEvent | null;
}> {
  const db = requireDb(dbArg);

  const [existingJoin] = await db
    .select({
      trade: trades,
      symbol: instruments.symbol,
      account: tradingAccounts,
    })
    .from(trades)
    .innerJoin(instruments, eq(trades.instrumentId, instruments.id))
    .innerJoin(tradingAccounts, eq(trades.tradingAccountId, tradingAccounts.id))
    .where(eq(trades.id, tradeId))
    .limit(1);

  if (!existingJoin) {
    throw new NotFoundError("Trade not found");
  }
  if (existingJoin.trade.userId !== userId) {
    throw new ForbiddenError("You do not have permission to update this trade");
  }

  const existing = existingJoin.trade;
  const now = new Date();
  const nextStatus: TradeStatus = body.status ?? existing.status;

  if (existing.status === "closed" && nextStatus !== "closed") {
    throw new ValidationError("Closed trades cannot be reopened");
  }

  const fees = body.fees ?? Number(existing.fees);
  let openedAt = existing.openedAt;
  let closedAt = existing.closedAt;
  let exitPriceStr = existing.exitPrice;
  let pnlStr = existing.pnl;
  let updatedAccountDto: TradingAccount | null = null;
  let createdBalanceEventDto: BalanceEvent | null = null;

  if (nextStatus === "open" && !openedAt) {
    openedAt = now;
  }

  const transitioningToClosed = nextStatus === "closed" && existing.status !== "closed";
  if (nextStatus === "closed") {
    const exitPrice = body.exitPrice ?? (existing.exitPrice ? Number(existing.exitPrice) : null);
    if (exitPrice === null) {
      throw new ValidationError("exitPrice is required to close a trade");
    }
    exitPriceStr = String(exitPrice);

    const snapshot = existing.calcSnapshot as unknown as TradeCalcSnapshot;
    const computedPnl = computeTradePnlFromSnapshot({
      direction: existing.direction,
      entry: Number(existing.entry),
      exitPrice,
      lots: Number(existing.lots),
      fees,
      snapshot: {
        contractSize: snapshot.contractSize,
        fxRateUsed: snapshot.fxRateUsed,
      },
    });
    pnlStr = computedPnl.toFixed(2);
    if (!closedAt) {
      closedAt = now;
    }

    if (transitioningToClosed) {
      const prevBal = roundMoney2(Number(existingJoin.account.balance));
      const nextBal = roundMoney2(Math.max(0.01, prevBal + computedPnl));
      const actualDelta = roundMoney2(nextBal - prevBal);

      const [updatedAcc] = await db
        .update(tradingAccounts)
        .set({
          balance: nextBal.toFixed(2),
          clientUpdatedAt: now,
          updatedAt: now,
        })
        .where(
          and(eq(tradingAccounts.id, existingJoin.account.id), eq(tradingAccounts.userId, userId))
        )
        .returning();

      if (updatedAcc) {
        updatedAccountDto = mapAccountRow(updatedAcc);
      }

      const [ev] = await db
        .insert(balanceEvents)
        .values({
          id: body.balanceEventId ?? crypto.randomUUID(),
          tradingAccountId: existingJoin.account.id,
          delta: actualDelta.toFixed(2),
          balanceAfter: nextBal.toFixed(2),
          reason: "trade",
          tradeId: existing.id,
          note: `${existingJoin.symbol} ${existing.direction} ${Number(existing.lots)} lots closed @ ${exitPrice}`,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: balanceEvents.id })
        .returning();

      if (ev) {
        createdBalanceEventDto = mapBalanceEventRow(ev);
      }
    }
  }

  const [updated] = await db
    .update(trades)
    .set({
      status: nextStatus,
      openedAt,
      closedAt,
      exitPrice: exitPriceStr,
      pnl: pnlStr,
      fees: fees.toFixed(2),
      setup: body.setup !== undefined ? body.setup : existing.setup,
      notes: body.notes !== undefined ? body.notes : existing.notes,
      updatedAt: now,
    })
    .where(and(eq(trades.id, tradeId), eq(trades.userId, userId)))
    .returning();

  if (!updated) {
    throw new InternalError("Failed to update trade");
  }

  const mapped = mapTradeRow(updated, {
    symbol: existingJoin.symbol,
    accountName: updatedAccountDto?.name ?? existingJoin.account.name,
    accountCcy: existingJoin.account.currency,
  });

  if (nextStatus === "open" && existing.status !== "open") {
    appEventBus.emit("trade.opened", { tradeId: mapped.id, userId });
  }
  if (transitioningToClosed && mapped.pnl !== null && mapped.pnl !== undefined) {
    appEventBus.emit("trade.closed", {
      tradeId: mapped.id,
      userId,
      tradingAccountId: mapped.tradingAccountId,
      pnl: mapped.pnl,
    });
    if (createdBalanceEventDto) {
      appEventBus.emit("account.balanceChanged", {
        tradingAccountId: mapped.tradingAccountId,
        delta: createdBalanceEventDto.delta,
        balanceAfter: createdBalanceEventDto.balanceAfter,
        reason: "trade",
      });
    }
  }

  return {
    trade: mapped,
    account: updatedAccountDto,
    balanceEvent: createdBalanceEventDto,
  };
}
