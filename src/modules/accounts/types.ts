import type { RiskMode } from "@/modules/risk-calculator/engine";

export type BalanceEventReason = "deposit" | "withdrawal" | "trade" | "adjustment";

export interface TradingAccount {
  id: string;
  name: string;
  currency: string;
  balance: number;
  leverage: number;
  defaultRiskMode: RiskMode;
  defaultRiskValue: number;
  brokerProfileId?: string | null;
  isDefault: boolean;
  archivedAt?: string | null;
  clientUpdatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BalanceEvent {
  id: string;
  tradingAccountId: string;
  delta: number;
  balanceAfter: number;
  reason: BalanceEventReason;
  tradeId?: string | null;
  note?: string | null;
  createdAt: string;
  updatedAt: string;
}
