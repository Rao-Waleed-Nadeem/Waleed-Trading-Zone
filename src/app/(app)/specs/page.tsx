import type { Metadata } from "next";
import { VerifySpecsScreen } from "@/modules/broker-profiles/ui/VerifySpecsScreen";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verify Broker Specs · Waleed Trading Zone",
  description:
    "Verify broker-specific contract size, pip size, lot step, limits, and symbol aliases.",
};

export default function SpecsPage() {
  return <VerifySpecsScreen />;
}
