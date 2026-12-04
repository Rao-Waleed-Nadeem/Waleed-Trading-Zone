import type { Metadata } from "next";
import { CalculatorScreen } from "@/modules/risk-calculator/ui/CalculatorScreen";

export const metadata: Metadata = {
  title: "Risk Calculator — Waleed Trading Zone",
  description: "Zero-latency position sizing and trading risk calculator.",
};

export default function CalculatorPage() {
  return <CalculatorScreen />;
}
