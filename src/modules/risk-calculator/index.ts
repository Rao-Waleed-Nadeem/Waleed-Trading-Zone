import type { ModuleDescriptor } from "@/modules/types";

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
  routes: [],
  navItems: [
    {
      id: "calculator",
      label: "Calculator",
      href: "/calculator",
      order: 1,
    },
  ],
};
