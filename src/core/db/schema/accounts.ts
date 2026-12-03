import {
  boolean,
  char,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { brokerProfiles } from "./instruments";

export const riskModeEnum = pgEnum("risk_mode", ["percent", "amount"]);

export const balanceEventReasonEnum = pgEnum("balance_event_reason", [
  "deposit",
  "withdrawal",
  "trade",
  "adjustment",
]);

export const tradingAccounts = pgTable("trading_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  currency: char("currency", { length: 3 }).notNull(),
  balance: numeric("balance", { precision: 18, scale: 2 }).notNull(),
  leverage: integer("leverage").notNull(),
  defaultRiskMode: riskModeEnum("default_risk_mode").default("percent").notNull(),
  defaultRiskValue: numeric("default_risk_value", { precision: 18, scale: 4 }).notNull(),
  brokerProfileId: uuid("broker_profile_id").references(() => brokerProfiles.id, {
    onDelete: "set null",
  }),
  isDefault: boolean("is_default").default(false).notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  clientUpdatedAt: timestamp("client_updated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const balanceEvents = pgTable("balance_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  tradingAccountId: uuid("trading_account_id")
    .notNull()
    .references(() => tradingAccounts.id, { onDelete: "cascade" }),
  delta: numeric("delta", { precision: 18, scale: 2 }).notNull(),
  balanceAfter: numeric("balance_after", { precision: 18, scale: 2 }).notNull(),
  reason: balanceEventReasonEnum("reason").notNull(),
  tradeId: uuid("trade_id"),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
