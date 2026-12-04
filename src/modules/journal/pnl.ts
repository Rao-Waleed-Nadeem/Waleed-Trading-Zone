import type { TradeDirection } from "@/modules/risk-calculator/engine";
import type { TradeCalcSnapshot } from "./types";

function roundMoney2(value: number): number {
  return Number(value.toFixed(2));
}

export interface ComputeTradePnlInput {
  direction: TradeDirection;
  entry: number;
  exitPrice: number;
  lots: number;
  contractSize: number;
  fxRateUsed: number;
  fees?: number;
}

/**
 * Pure P&L computation using the trade's planning-time `contractSize` and `fxRateUsed`
 * (`signedMove * contractSize * fxRateUsed * lots - fees`).
 */
export function computeTradePnl(input: ComputeTradePnlInput): number {
  if (
    !Number.isFinite(input.entry) ||
    !Number.isFinite(input.exitPrice) ||
    input.exitPrice <= 0 ||
    !Number.isFinite(input.lots) ||
    input.lots <= 0 ||
    !Number.isFinite(input.contractSize) ||
    input.contractSize <= 0 ||
    !Number.isFinite(input.fxRateUsed) ||
    input.fxRateUsed <= 0
  ) {
    throw new Error("Invalid numeric inputs for P&L calculation");
  }

  const signedMove =
    input.direction === "LONG" ? input.exitPrice - input.entry : input.entry - input.exitPrice;
  const grossPnl = signedMove * input.contractSize * input.fxRateUsed * input.lots;
  const fees = Number.isFinite(input.fees) ? (input.fees ?? 0) : 0;
  return roundMoney2(grossPnl - fees);
}

export function computeTradePnlFromSnapshot(params: {
  direction: TradeDirection;
  entry: number;
  exitPrice: number;
  lots: number;
  fees?: number;
  snapshot: Pick<TradeCalcSnapshot, "contractSize" | "fxRateUsed">;
}): number {
  return computeTradePnl({
    direction: params.direction,
    entry: params.entry,
    exitPrice: params.exitPrice,
    lots: params.lots,
    contractSize: params.snapshot.contractSize,
    fxRateUsed: params.snapshot.fxRateUsed,
    fees: params.fees,
  });
}
