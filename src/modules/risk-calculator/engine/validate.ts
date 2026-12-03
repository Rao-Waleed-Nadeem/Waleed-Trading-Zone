import type { RiskError, RiskInput, TradeDirection } from "./types";

export type ValidationResult =
  { ok: true; direction: TradeDirection } | { ok: false; error: RiskError };

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function hasNonEmptyText(value: string): boolean {
  if (value.length === 0) {
    return false;
  }
  const first = value.charCodeAt(0);
  const last = value.charCodeAt(value.length - 1);
  if (first > 32 && last > 32) {
    return true;
  }
  return value.trim().length > 0;
}

function invalidInputError(message: string, field?: string): RiskError {
  return {
    code: "INVALID_INPUT",
    message,
    ...(field ? { field } : {}),
  };
}

export function detectTradeDirection(entry: number, sl: number, tp: number): TradeDirection | null {
  if (sl < entry && tp > entry) {
    return "LONG";
  }
  if (sl > entry && tp < entry) {
    return "SHORT";
  }
  return null;
}

export function validateAndDetect(input: RiskInput): TradeDirection | RiskError {
  if (!hasNonEmptyText(input.accountCcy)) {
    return invalidInputError("Account currency is required", "accountCcy");
  }

  const { instrument } = input;
  if (!hasNonEmptyText(instrument.quoteCcy)) {
    return invalidInputError("Instrument quote currency is required", "instrument.quoteCcy");
  }
  if (!isPositiveFinite(input.balance)) {
    return invalidInputError("Account balance must be a positive number", "balance");
  }
  if (!isPositiveFinite(input.leverage)) {
    return invalidInputError("Account leverage must be a positive number", "leverage");
  }
  if (!isPositiveFinite(input.riskValue)) {
    return invalidInputError("Risk value must be a positive number", "riskValue");
  }
  if (input.riskMode === "percent" && input.riskValue > 100) {
    return invalidInputError("Risk percentage cannot exceed 100%", "riskValue");
  }
  if (
    input.highRiskPercentThreshold !== undefined &&
    (!Number.isFinite(input.highRiskPercentThreshold) || input.highRiskPercentThreshold <= 0)
  ) {
    return invalidInputError(
      "High-risk percentage threshold must be a positive number",
      "highRiskPercentThreshold"
    );
  }

  if (!isPositiveFinite(input.entry)) {
    return invalidInputError("Entry price must be a positive number", "entry");
  }
  if (!isPositiveFinite(input.sl)) {
    return invalidInputError("Stop Loss price must be a positive number", "sl");
  }
  if (!isPositiveFinite(input.tp)) {
    return invalidInputError("Take Profit price must be a positive number", "tp");
  }

  if (!isPositiveFinite(instrument.contractSize)) {
    return invalidInputError("Contract size must be a positive number", "instrument.contractSize");
  }
  if (!isPositiveFinite(instrument.pipSize)) {
    return invalidInputError("Pip size must be a positive number", "instrument.pipSize");
  }
  if (!Number.isInteger(instrument.digits) || instrument.digits < 0) {
    return invalidInputError(
      "Instrument digits must be a non-negative integer",
      "instrument.digits"
    );
  }
  if (!isPositiveFinite(instrument.volumeMin)) {
    return invalidInputError(
      "Minimum lot volume must be a positive number",
      "instrument.volumeMin"
    );
  }
  if (!isPositiveFinite(instrument.volumeStep)) {
    return invalidInputError("Lot volume step must be a positive number", "instrument.volumeStep");
  }
  if (!isPositiveFinite(instrument.volumeMax) || instrument.volumeMax < instrument.volumeMin) {
    return invalidInputError(
      "Maximum lot volume must be greater than or equal to minimum lot volume",
      "instrument.volumeMax"
    );
  }
  if (instrument.leverageCap !== undefined && !isPositiveFinite(instrument.leverageCap)) {
    return invalidInputError(
      "Instrument leverage cap must be a positive number",
      "instrument.leverageCap"
    );
  }

  const direction = detectTradeDirection(input.entry, input.sl, input.tp);
  if (!direction) {
    return {
      code: "INVALID_LEVELS",
      message:
        "Invalid Entry, Stop Loss, and Take Profit ordering. Long trades require SL < Entry < TP; short trades require TP < Entry < SL.",
      field: "sl",
    };
  }

  return direction;
}

export function validateRiskInput(input: RiskInput): ValidationResult {
  const result = validateAndDetect(input);
  if (typeof result === "string") {
    return { ok: true, direction: result };
  }
  return { ok: false, error: result };
}
