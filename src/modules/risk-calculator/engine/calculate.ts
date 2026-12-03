import Decimal from "decimal.js-light";
import { resolveFxCurrency } from "./fx";
import type { RiskCalculationResult, RiskInput, RiskWarning } from "./types";
import { validateRiskInput } from "./validate";

const DEFAULT_HIGH_RISK_PERCENT = 2;
const STALE_FX_AGE_MS = 10 * 60 * 1000;
const FLOAT_EPSILON = 1e-12;
const RR_EPSILON = 1e-9;

interface StepInfo {
  decimal: Decimal;
  scale: number;
  intStep: number;
  useFastScale: boolean;
}

const stepCache = new Map<number, StepInfo>();

function getStepInfo(step: number): StepInfo {
  let cached = stepCache.get(step);
  if (!cached) {
    if (stepCache.size >= 256) {
      stepCache.clear();
    }
    const decimal = new Decimal(step);
    const dp = decimal.dp();
    const scale = 10 ** dp;
    const intStep = decimal.mul(scale).toNumber();
    const useFastScale =
      dp <= 8 && Number.isSafeInteger(scale) && Number.isSafeInteger(intStep) && intStep > 0;
    cached = { decimal, scale, intStep, useFastScale };
    stepCache.set(step, cached);
  }
  return cached;
}

/**
 * Floors `rawLots` down to the nearest multiple of `volumeStep` using
 * decimal-safe arithmetic (avoiding IEEE-754 drift such as `0.029999999999999995`
 * flooring to `0.02` instead of `0.03`).
 */
export function roundLotsToStep(rawLots: number, volumeStep: number): number {
  if (
    !Number.isFinite(rawLots) ||
    !Number.isFinite(volumeStep) ||
    rawLots <= 0 ||
    volumeStep <= 0
  ) {
    return 0;
  }

  const ratio = rawLots / volumeStep;
  const epsilon = Math.max(FLOAT_EPSILON, ratio * FLOAT_EPSILON);
  const steps = Math.floor(ratio + epsilon);
  if (steps <= 0) {
    return 0;
  }

  const info = getStepInfo(volumeStep);
  if (info.useFastScale) {
    const scaled = steps * info.intStep;
    if (Number.isSafeInteger(scaled)) {
      return scaled / info.scale;
    }
  }

  return info.decimal.mul(steps).toNumber();
}

export function calculateRisk(input: RiskInput): RiskCalculationResult {
  const validation = validateRiskInput(input);
  if (!validation.ok) {
    return validation;
  }

  const { direction } = validation;
  const {
    accountCcy,
    balance,
    leverage,
    riskMode,
    riskValue,
    entry,
    sl,
    tp,
    instrument,
    fx,
    fxAgeMs,
    highRiskPercentThreshold = DEFAULT_HIGH_RISK_PERCENT,
  } = input;

  const warnings: RiskWarning[] = [];

  const slDistance = Math.abs(entry - sl);
  const tpDistance = Math.abs(tp - entry);
  const rr = tpDistance / slDistance;

  const requestedRiskAmount = riskMode === "percent" ? (balance * riskValue) / 100 : riskValue;
  const requestedRiskPercent = riskMode === "percent" ? riskValue : (riskValue / balance) * 100;

  if (riskMode === "amount" && requestedRiskAmount > balance + FLOAT_EPSILON) {
    warnings.push({
      code: "RISK_EXCEEDS_BALANCE",
      message: "Risk amount exceeds account balance.",
      meta: { riskAmount: requestedRiskAmount, balance },
    });
  }

  const sameCurrency =
    instrument.quoteCcy === accountCcy ||
    resolveFxCurrency(instrument.quoteCcy) === resolveFxCurrency(accountCcy);
  const conv = sameCurrency ? 1 : fx(instrument.quoteCcy, accountCcy);

  if (conv === null || !Number.isFinite(conv) || conv <= 0) {
    const pair = `${instrument.quoteCcy.trim().toUpperCase()}/${accountCcy.trim().toUpperCase()}`;
    return {
      ok: false,
      error: {
        code: "FX_UNAVAILABLE",
        message: `FX conversion rate unavailable for ${pair}.`,
        missingPair: pair,
      },
    };
  }

  const lossPerLot = slDistance * instrument.contractSize * conv;
  const profitPerLot = tpDistance * instrument.contractSize * conv;
  const rawLots = requestedRiskAmount / lossPerLot;

  const flooredLots = roundLotsToStep(rawLots, instrument.volumeStep);
  let lots = flooredLots;
  let minLotRisk: number | undefined;
  let minLotRiskPercent: number | undefined;

  if (lots > instrument.volumeMax + FLOAT_EPSILON) {
    lots = roundLotsToStep(instrument.volumeMax, instrument.volumeStep);
    warnings.push({
      code: "CLAMPED_MAX_LOT",
      message: `Lot size clamped to maximum volume (${instrument.volumeMax}).`,
      meta: { rawLots, volumeMax: instrument.volumeMax },
    });
  }

  if (lots < instrument.volumeMin - FLOAT_EPSILON) {
    lots = 0;
    minLotRisk = instrument.volumeMin * lossPerLot;
    minLotRiskPercent = (minLotRisk / balance) * 100;
    warnings.push({
      code: "BELOW_MIN_LOT",
      message: `Calculated size is below minimum lot (${instrument.volumeMin}). Minimum lot would risk ${minLotRisk.toFixed(2)} ${accountCcy}.`,
      meta: {
        volumeMin: instrument.volumeMin,
        minLotRisk,
        minLotRiskPercent,
      },
    });
  }

  const actualRisk = lots * lossPerLot;
  const actualRiskPercent = (actualRisk / balance) * 100;
  const potentialProfit = lots * profitPerLot;

  const slPips = slDistance / instrument.pipSize;
  const tpPips = tpDistance / instrument.pipSize;
  const pipUnitLabel =
    instrument.assetClass === "index" || instrument.assetClass === "crypto" ? "points" : "pips";

  const effectiveLeverage =
    instrument.leverageCap !== undefined ? Math.min(leverage, instrument.leverageCap) : leverage;
  const margin = (lots * instrument.contractSize * entry * conv) / effectiveLeverage;

  if (margin > balance + RR_EPSILON) {
    warnings.push({
      code: "MARGIN_EXCEEDS_BALANCE",
      message: "Required margin exceeds account balance.",
      meta: { margin, balance },
    });
  } else if (margin > balance * 0.5 + RR_EPSILON) {
    warnings.push({
      code: "LOW_FREE_MARGIN",
      message: "Required margin uses more than 50% of account balance.",
      meta: { margin, balance },
    });
  }

  const pipValuePerLot = instrument.pipSize * instrument.contractSize * conv;
  const breakevenWinRate = 1 / (1 + rr);

  if (
    Math.max(requestedRiskPercent, actualRiskPercent) >
    highRiskPercentThreshold + FLOAT_EPSILON
  ) {
    warnings.push({
      code: "HIGH_RISK",
      message: `Risk exceeds ${highRiskPercentThreshold}% threshold.`,
      meta: { riskPercent: requestedRiskPercent, threshold: highRiskPercentThreshold },
    });
  }

  if (rr < 1 - RR_EPSILON) {
    warnings.push({
      code: "RR_BELOW_1",
      message: "Reward-to-risk ratio is below 1:1.",
      meta: { rr },
    });
  }

  if (!sameCurrency && fxAgeMs !== undefined && fxAgeMs > STALE_FX_AGE_MS) {
    warnings.push({
      code: "STALE_FX",
      message: "FX conversion rate is older than 10 minutes.",
      meta: { fxAgeMs },
    });
  }

  return {
    ok: true,
    data: {
      direction,
      lots,
      rawLots,
      requestedRiskAmount,
      requestedRiskPercent,
      actualRisk,
      actualRiskPercent,
      potentialProfit,
      rr,
      slDistance,
      tpDistance,
      slPips,
      tpPips,
      pipUnitLabel,
      lossPerLot,
      profitPerLot,
      pipValuePerLot,
      margin,
      effectiveLeverage,
      breakevenWinRate,
      fxRateUsed: conv,
      ...(minLotRisk !== undefined ? { minLotRisk, minLotRiskPercent } : {}),
      warnings,
    },
  };
}
