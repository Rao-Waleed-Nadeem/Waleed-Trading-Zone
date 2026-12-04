import type { WaleedTradingZoneLocalDb } from "@/core/storage/localDb";
import { getLocalDbAsync } from "@/core/storage/localDbAsync";
import type { RiskMode } from "@/modules/risk-calculator/engine";

const KEY_ACCOUNT = "calculator:account";
const KEY_LAST_SYMBOL = "calculator:lastSymbol";
const KEY_LEVELS_PREFIX = "calculator:levels:";

export interface SavedCalculatorAccount {
  balance: string;
  currency: string;
  leverage: string;
  riskMode: RiskMode;
  riskValue: string;
}

export interface SavedInstrumentLevels {
  entry: string;
  sl: string;
  tp: string;
}

export const DEFAULT_CALCULATOR_ACCOUNT: SavedCalculatorAccount = {
  balance: "1000",
  currency: "USD",
  leverage: "100",
  riskMode: "percent",
  riskValue: "1",
};

export const DEFAULT_SYMBOL = "EURUSD";

function resolveDb(
  dbArg?: WaleedTradingZoneLocalDb | null
): Promise<WaleedTradingZoneLocalDb | null> {
  return dbArg === undefined ? getLocalDbAsync() : Promise.resolve(dbArg);
}

export async function loadCalculatorAccount(
  dbArg?: WaleedTradingZoneLocalDb | null
): Promise<SavedCalculatorAccount | null> {
  const db = await resolveDb(dbArg);
  if (!db) return null;

  try {
    const entry = await db.kv.get(KEY_ACCOUNT);
    if (!entry || typeof entry.value !== "object" || entry.value === null) {
      return null;
    }
    const raw = entry.value as Partial<SavedCalculatorAccount>;
    if (
      typeof raw.balance !== "string" ||
      typeof raw.currency !== "string" ||
      typeof raw.leverage !== "string" ||
      (raw.riskMode !== "percent" && raw.riskMode !== "amount") ||
      typeof raw.riskValue !== "string"
    ) {
      return null;
    }
    return {
      balance: raw.balance,
      currency: raw.currency,
      leverage: raw.leverage,
      riskMode: raw.riskMode,
      riskValue: raw.riskValue,
    };
  } catch {
    return null;
  }
}

export async function saveCalculatorAccount(
  account: SavedCalculatorAccount,
  dbArg?: WaleedTradingZoneLocalDb | null
): Promise<void> {
  const db = await resolveDb(dbArg);
  if (!db) return;

  try {
    await db.kv.put({
      key: KEY_ACCOUNT,
      value: account,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal: calculator stays usable without persistence.
  }
}

export async function loadLastSymbol(
  dbArg?: WaleedTradingZoneLocalDb | null
): Promise<string | null> {
  const db = await resolveDb(dbArg);
  if (!db) return null;

  try {
    const entry = await db.kv.get(KEY_LAST_SYMBOL);
    return typeof entry?.value === "string" && entry.value.trim() !== ""
      ? entry.value.trim().toUpperCase()
      : null;
  } catch {
    return null;
  }
}

export async function saveLastSymbol(
  symbol: string,
  dbArg?: WaleedTradingZoneLocalDb | null
): Promise<void> {
  const db = await resolveDb(dbArg);
  if (!db) return;

  try {
    await db.kv.put({
      key: KEY_LAST_SYMBOL,
      value: symbol.trim().toUpperCase(),
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
}

export async function loadInstrumentLevels(
  symbol: string,
  dbArg?: WaleedTradingZoneLocalDb | null
): Promise<SavedInstrumentLevels | null> {
  const db = await resolveDb(dbArg);
  if (!db) return null;

  try {
    const key = `${KEY_LEVELS_PREFIX}${symbol.trim().toUpperCase()}`;
    const entry = await db.kv.get(key);
    if (!entry || typeof entry.value !== "object" || entry.value === null) {
      return null;
    }
    const raw = entry.value as Partial<SavedInstrumentLevels>;
    if (typeof raw.entry !== "string" || typeof raw.sl !== "string" || typeof raw.tp !== "string") {
      return null;
    }
    return {
      entry: raw.entry,
      sl: raw.sl,
      tp: raw.tp,
    };
  } catch {
    return null;
  }
}

export async function saveInstrumentLevels(
  symbol: string,
  levels: SavedInstrumentLevels,
  dbArg?: WaleedTradingZoneLocalDb | null
): Promise<void> {
  const db = await resolveDb(dbArg);
  if (!db) return;

  try {
    const key = `${KEY_LEVELS_PREFIX}${symbol.trim().toUpperCase()}`;
    await db.kv.put({
      key,
      value: levels,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
}
