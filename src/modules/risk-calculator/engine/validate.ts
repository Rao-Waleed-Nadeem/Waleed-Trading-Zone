import type { RiskError, RiskInput, TradeDirection } from "./types";

export type ValidationResult =
  { ok: true; direction: TradeDirection } | { ok: false; error: RiskError };

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function invalidInput(message: string, field?: string): ValidationResult {
  return {
    ok: false,
    error: {
      code: "INVALID_INPUT",
      message,
      ...(field ? { field } : {}),
    },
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

export function validateRiskInput(input: RiskInput): ValidationResult {
  if (!input.accountCcy || input.accountCcy.trim() === "") {
    return invalidInput("Account currency is required", "accountCcy");
  }
  if (!input.instrument.quoteCcy || input.instrument.quoteCcy.trim() === "") {
    return invalidInput("Instrument quote currency is required", "instrument.quoteCcy");
  }
  if (!isPositiveFinite(input.balance)) {
    return invalidInput("Account balance must be a positive number", "balance");
  }
  if (!isPositiveFinite(input.leverage)) {
    return invalidInput("Account leverage must be a positive number", "leverage");
  }
  if (!isPositiveFinite(input.riskValue)) {
    return invalidInput("Risk value must be a positive number", "riskValue");
  }
  if (input.riskMode === "percent" && input.riskValue > 100) {
    return invalidInput("Risk percentage cannot exceed 100%", "riskValue");
  }
  if (
    input.highRiskPercentThreshold !== undefined &&
    (!Number.isFinite(input.highRiskPercentThreshold) || input.highRiskPercentThreshold <= 0)
  ) {
    return invalidInput(
      "High-risk percentage threshold must be a positive number",
      "highRiskPercentThreshold"
    );
  }

  if (!isPositiveFinite(input.entry)) {
    return invalidInput("Entry price must be a positive number", "entry");
  }
  if (!isPositiveFinite(input.sl)) {
    return invalidInput("Stop Loss price must be a positive number", "sl");
  }
  if (!isPositiveFinite(input.tp)) {
    return invalidInput("Take Profit price must be a positive number", "tp");
  }

  const { instrument } = input;
  if (!isPositiveFinite(instrument.contractSize)) {
    return invalidInput("Contract size must be a positive number", "instrument.contractSize");
  }
  if (!isPositiveFinite(instrument.pipSize)) {
    return invalidInput("Pip size must be a positive number", "instrument.pipSize");
  }
  if (!Number.isInteger(instrument.digits) || instrument.digits < 0) {
    return invalidInput("Instrument digits must be a non-negative integer", "instrument.digits");
  }
  if (!isPositiveFinite(instrument.volumeMin)) {
    return invalidInput("Minimum lot volume must be a positive number", "instrument.volumeMin");
  }
  if (!isPositiveFinite(instrument.volumeStep)) {
    return invalidInput("Lot volume step must be a positive number", "instrument.volumeStep");
  }
  if (!isPositiveFinite(instrument.volumeMax) || instrument.volumeMax < instrument.volumeMin) {
    return invalidInput(
      "Maximum lot volume must be greater than or equal to minimum lot volume",
      "instrument.volumeMax"
    );
  }
  if (instrument.leverageCap !== undefined && !isPositiveFinite(instrument.leverageCap)) {
    return invalidInput(
      "Instrument leverage cap must be a positive number",
      "instrument.leverageCap"
    );
  }

  const direction = detectTradeDirection(input.entry, input.sl, input.tp);
  if (!direction) {
    return {
      ok: false,
      error: {
        code: "INVALID_LEVELS",
        message:
          "Invalid Entry, Stop Loss, and Take Profit ordering. Long trades require SL < Entry < TP; short trades require TP < Entry < SL.",
        field: "sl",
      },
    };
  }

  return { ok: true, direction };
}
