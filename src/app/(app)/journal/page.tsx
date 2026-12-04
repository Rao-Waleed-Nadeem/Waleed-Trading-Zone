import type { Metadata } from "next";
import { JournalScreen } from "@/modules/journal/ui/JournalScreen";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Trade Journal · Waleed Trading Zone",
  description: "Track planned setups, mark trades open/closed, and log P&L balance events.",
};

export default function JournalPage() {
  return <JournalScreen />;
}
