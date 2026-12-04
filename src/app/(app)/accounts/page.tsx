import type { Metadata } from "next";
import { getConfiguredOAuthProviders } from "@/core/auth/providers";
import { AccountsScreen } from "@/modules/accounts/ui/AccountsScreen";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Accounts · Waleed Trading Zone",
  description: "Manage trading accounts, balance events, and optional cloud sync.",
};

export default function AccountsPage() {
  const providers = getConfiguredOAuthProviders();
  return <AccountsScreen initialProviders={providers} />;
}
