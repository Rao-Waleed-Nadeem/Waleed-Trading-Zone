import type {
  RiskCalculationOutput,
  RiskMode,
  TradeDirection,
} from "@/modules/risk-calculator/engine";

export type TradeStatus = "planned" | "open" | "closed" | "cancelled";

export interface TradeCalcSnapshot {
  symbol: string;
  instrumentName: string;
  accountName: string;
  accountCcy: string;
  balanceAtPlan: number;
  leverage: number;
  riskMode: RiskMode;
  riskValue: number;
  contractSize: number;
  pipSize: number;
  digits: number;
  quoteCcy: string;
  fxRateUsed: number;
  brokerProfileId?: string | null;
  brokerProfileName?: string | null;
  output: RiskCalculationOutput;
}

export interface TradeRecord {
  id: string;
  tradingAccountId: string;
  instrumentId: string;
  symbol: string;
  accountCcy: string;
  accountName: string;
  direction: TradeDirection;
  status: TradeStatus;
  entry: number;
  sl: number;
  tp: number;
  lots: number;
  riskAmount: number;
  riskPercent: number;
  rr: number;
  plannedAt: string;
  openedAt?: string | null;
  closedAt?: string | null;
  exitPrice?: number | null;
  pnl?: number | null;
  fees: number;
  setup?: string | null;
  notes?: string | null;
  screenshots: string[];
  calcSnapshot: TradeCalcSnapshot;
  createdAt: string;
  updatedAt: string;
}
