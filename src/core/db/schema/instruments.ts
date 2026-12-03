import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

export const assetClassEnum = pgEnum("asset_class", [
  "forex",
  "metal",
  "index",
  "energy",
  "crypto",
  "stock",
  "etf",
  "commodity",
]);

export const instrumentSourceEnum = pgEnum("instrument_source", [
  "seed",
  "yahoo",
  "binance",
  "twelvedata",
  "manual",
]);

export const brokerProfiles = pgTable("broker_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  notes: text("notes"),
  isDefault: boolean("is_default").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const instruments = pgTable(
  "instruments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    symbol: text("symbol").notNull(),
    name: text("name").notNull(),
    assetClass: assetClassEnum("asset_class").notNull(),
    baseCcy: text("base_ccy"),
    quoteCcy: text("quote_ccy").notNull(),
    contractSize: numeric("contract_size", { precision: 20, scale: 8 }).notNull(),
    pipSize: numeric("pip_size", { precision: 20, scale: 8 }).notNull(),
    digits: integer("digits").notNull(),
    volumeMin: numeric("volume_min", { precision: 18, scale: 8 }).notNull(),
    volumeStep: numeric("volume_step", { precision: 18, scale: 8 }).notNull(),
    volumeMax: numeric("volume_max", { precision: 18, scale: 8 }).notNull(),
    leverageCap: integer("leverage_cap"),
    yahooSymbol: text("yahoo_symbol"),
    binanceSymbol: text("binance_symbol"),
    source: instrumentSourceEnum("source").default("seed").notNull(),
    verified: boolean("verified").default(false).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("instruments_global_symbol_uidx")
      .on(t.symbol)
      .where(sql`${t.createdBy} IS NULL AND ${t.deletedAt} IS NULL`),
    uniqueIndex("instruments_user_symbol_uidx")
      .on(t.createdBy, sql`lower(${t.symbol})`)
      .where(sql`${t.createdBy} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    index("instruments_symbol_lower_idx").on(sql`lower(${t.symbol})`),
    index("instruments_name_trgm_idx").using("gin", sql`${t.name} gin_trgm_ops`),
  ]
);

export const instrumentOverrides = pgTable(
  "instrument_overrides",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    brokerProfileId: uuid("broker_profile_id")
      .notNull()
      .references(() => brokerProfiles.id, { onDelete: "cascade" }),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => instruments.id, { onDelete: "cascade" }),
    contractSize: numeric("contract_size", { precision: 20, scale: 8 }),
    pipSize: numeric("pip_size", { precision: 20, scale: 8 }),
    digits: integer("digits"),
    volumeMin: numeric("volume_min", { precision: 18, scale: 8 }),
    volumeStep: numeric("volume_step", { precision: 18, scale: 8 }),
    volumeMax: numeric("volume_max", { precision: 18, scale: 8 }),
    leverageCap: integer("leverage_cap"),
    symbolAlias: text("symbol_alias"),
    verified: boolean("verified").default(false).notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("instrument_overrides_profile_instrument_uidx").on(
      t.brokerProfileId,
      t.instrumentId
    ),
  ]
);
