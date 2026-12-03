export type AssetClass =
  "forex" | "metal" | "index" | "energy" | "crypto" | "stock" | "etf" | "commodity";

export interface Instrument {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  baseCcy?: string;
  quoteCcy: string;
  contractSize: number;
  pipSize: number;
  digits: number;
  volumeMin: number;
  volumeStep: number;
  volumeMax: number;
  leverageCap?: number;
  yahooSymbol?: string;
  binanceSymbol?: string;
  verified: boolean;
}

export type RiskMode = "percent" | "amount";

export type TradeDirection = "LONG" | "SHORT";

export type FxLookup = (from: string, to: string) => number | null;

export interface RiskInput {
  accountCcy: string;
  balance: number;
  leverage: number;
  riskMode: RiskMode;
  riskValue: number;
  entry: number;
  sl: number;
  tp: number;
  instrument: Instrument;
  fx: FxLookup;
  /** Optional FX rate age in milliseconds (emits STALE_FX when > 10 minutes). */
  fxAgeMs?: number;
  /** Soft high-risk percentage threshold (defaults to 2%). */
  highRiskPercentThreshold?: number;
}

export type RiskErrorCode = "INVALID_INPUT" | "INVALID_LEVELS" | "FX_UNAVAILABLE";

export interface RiskError {
  code: RiskErrorCode;
  message: string;
  field?: string;
  missingPair?: string;
}

export type RiskWarningCode =
  | "BELOW_MIN_LOT"
  | "RISK_EXCEEDS_BALANCE"
  | "CLAMPED_MAX_LOT"
  | "MARGIN_EXCEEDS_BALANCE"
  | "LOW_FREE_MARGIN"
  | "HIGH_RISK"
  | "RR_BELOW_1"
  | "STALE_FX";

export interface RiskWarning {
  code: RiskWarningCode;
  message: string;
  meta?: Record<string, number | string>;
}

export interface RiskCalculationOutput {
  direction: TradeDirection;
  lots: number;
  rawLots: number;
  requestedRiskAmount: number;
  requestedRiskPercent: number;
  actualRisk: number;
  actualRiskPercent: number;
  potentialProfit: number;
  rr: number;
  slDistance: number;
  tpDistance: number;
  slPips: number;
  tpPips: number;
  pipUnitLabel: "pips" | "points";
  lossPerLot: number;
  profitPerLot: number;
  pipValuePerLot: number;
  margin: number;
  effectiveLeverage: number;
  breakevenWinRate: number;
  fxRateUsed: number;
  minLotRisk?: number;
  minLotRiskPercent?: number;
  warnings: RiskWarning[];
}

export type RiskCalculationResult =
  { ok: true; data: RiskCalculationOutput } | { ok: false; error: RiskError };
