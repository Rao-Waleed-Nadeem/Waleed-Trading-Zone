import type { ModuleDescriptor } from "@/modules/types";
import { calculateRiskBodySchema, calculateRiskResponseSchema } from "./schemas";

export {
  calculateRisk,
  createFxLookup,
  detectTradeDirection,
  roundLotsToStep,
  validateRiskInput,
} from "./engine";
export type {
  AssetClass,
  FxLookup,
  Instrument,
  RiskCalculationOutput,
  RiskCalculationResult,
  RiskError,
  RiskErrorCode,
  RiskInput,
  RiskMode,
  RiskWarning,
  RiskWarningCode,
  TradeDirection,
} from "./engine";
export const riskCalculatorModule: ModuleDescriptor = {
  id: "risk-calculator",
  name: "Risk Calculator",
  version: "1.0.0",
  enabled: true,
  routes: [
    {
      method: "POST",
      path: "/risk/calculate",
      summary: "Server mirror of the pure client risk & position-size engine",
      tags: ["Risk Calculator"],
      auth: "public",
      bodySchema: calculateRiskBodySchema,
      responseSchema: calculateRiskResponseSchema,
    },
  ],
  navItems: [
    {
      id: "calculator",
      label: "Calculator",
      href: "/calculator",
      order: 1,
    },
  ],
};
