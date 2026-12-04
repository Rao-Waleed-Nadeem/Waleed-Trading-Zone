import Dexie, { type DexieOptions, type Table } from "dexie";
import type { BalanceEvent, TradingAccount } from "@/modules/accounts/types";
import type { CatalogInstrument } from "@/modules/instruments/types";

export interface LocalMetaEntry {
  key: string;
  value: string;
  updatedAt: string;
}

export interface LocalKvEntry {
  key: string;
  value: unknown;
  updatedAt: string;
}

export class WaleedTradingZoneLocalDb extends Dexie {
  instruments!: Table<CatalogInstrument, string>;
  meta!: Table<LocalMetaEntry, string>;
  kv!: Table<LocalKvEntry, string>;
  accounts!: Table<TradingAccount, string>;
  balanceEvents!: Table<BalanceEvent, string>;

  constructor(name = "waleed-trading-zone", options?: DexieOptions) {
    super(name, options);

    this.version(1).stores({
      instruments: "symbol, id, assetClass, source, updatedAt",
      meta: "key",
      kv: "key",
    });

    this.version(2).stores({
      instruments: "symbol, id, assetClass, source, updatedAt",
      meta: "key",
      kv: "key",
      accounts: "id, isDefault, archivedAt, updatedAt",
      balanceEvents: "id, tradingAccountId, createdAt",
    });
  }
}

export function createLocalDb(
  name = "waleed-trading-zone",
  options?: DexieOptions
): WaleedTradingZoneLocalDb {
  return new WaleedTradingZoneLocalDb(name, options);
}

let sharedLocalDb: WaleedTradingZoneLocalDb | null = null;

export function getLocalDb(): WaleedTradingZoneLocalDb | null {
  if (typeof indexedDB === "undefined") {
    return null;
  }

  if (!sharedLocalDb) {
    sharedLocalDb = createLocalDb();
  }

  return sharedLocalDb;
}

export function resetLocalDbCache(): void {
  if (sharedLocalDb) {
    sharedLocalDb.close();
    sharedLocalDb = null;
  }
}
