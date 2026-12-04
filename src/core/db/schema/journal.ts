import { sql } from "drizzle-orm";
import {
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { tradingAccounts } from "./accounts";
import { users } from "./auth";
import { instruments } from "./instruments";

export const tradeDirectionEnum = pgEnum("trade_direction", ["LONG", "SHORT"]);

export const tradeStatusEnum = pgEnum("trade_status", ["planned", "open", "closed", "cancelled"]);

export const trades = pgTable(
  "trades",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tradingAccountId: uuid("trading_account_id")
      .notNull()
      .references(() => tradingAccounts.id, { onDelete: "cascade" }),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => instruments.id, { onDelete: "restrict" }),
    direction: tradeDirectionEnum("direction").notNull(),
    status: tradeStatusEnum("status").default("planned").notNull(),
    entry: numeric("entry", { precision: 20, scale: 8 }).notNull(),
    sl: numeric("sl", { precision: 20, scale: 8 }).notNull(),
    tp: numeric("tp", { precision: 20, scale: 8 }).notNull(),
    lots: numeric("lots", { precision: 18, scale: 8 }).notNull(),
    riskAmount: numeric("risk_amount", { precision: 18, scale: 2 }).notNull(),
    riskPercent: numeric("risk_percent", { precision: 10, scale: 4 }).notNull(),
    rr: numeric("rr", { precision: 12, scale: 4 }).notNull(),
    plannedAt: timestamp("planned_at", { withTimezone: true }).defaultNow().notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    exitPrice: numeric("exit_price", { precision: 20, scale: 8 }),
    pnl: numeric("pnl", { precision: 18, scale: 2 }),
    fees: numeric("fees", { precision: 18, scale: 2 }).default("0").notNull(),
    setup: text("setup"),
    notes: text("notes"),
    screenshots: jsonb("screenshots").$type<string[]>().default([]).notNull(),
    calcSnapshot: jsonb("calc_snapshot").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("trades_user_status_idx").on(t.userId, t.status),
    index("trades_account_idx").on(t.tradingAccountId),
    index("trades_planned_at_idx").on(t.plannedAt),
  ]
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("tags_user_name_uidx").on(t.userId, sql`lower(${t.name})`)]
);

export const tradeTags = pgTable(
  "trade_tags",
  {
    tradeId: uuid("trade_id")
      .notNull()
      .references(() => trades.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.tradeId, t.tagId] })]
);

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("api_keys_hash_uidx").on(t.keyHash), index("api_keys_user_idx").on(t.userId)]
);
