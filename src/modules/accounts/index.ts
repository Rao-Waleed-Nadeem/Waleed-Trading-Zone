import type { ModuleDescriptor } from "@/modules/types";
import {
  accountDetailResponseSchema,
  accountsListResponseSchema,
  createAccountBodySchema,
  meResponseSchema,
  syncBodySchema,
  syncResponseSchema,
  updateAccountBodySchema,
} from "./schemas";

export {
  accountDetailResponseSchema,
  accountIdParamSchema,
  accountRiskModeSchema,
  accountsListResponseSchema,
  balanceEventReasonSchema,
  balanceEventSchema,
  createAccountBodySchema,
  currencyCodeSchema,
  meResponseSchema,
  syncBodySchema,
  syncResponseSchema,
  tradingAccountSchema,
  updateAccountBodySchema,
} from "./schemas";
export type { CreateAccountBody, SyncBody, UpdateAccountBody } from "./schemas";
export type { BalanceEvent, BalanceEventReason, TradingAccount } from "./types";

export const accountsModule: ModuleDescriptor = {
  id: "accounts",
  name: "Trading Accounts & Auth",
  version: "1.0.0",
  enabled: true,
  routes: [
    {
      method: "GET",
      path: "/me",
      summary: "Get authenticated user profile and configured OAuth providers",
      tags: ["Auth"],
      auth: "user",
      responseSchema: meResponseSchema,
    },
    {
      method: "GET",
      path: "/accounts",
      summary: "List user trading accounts and balance history",
      tags: ["Accounts"],
      auth: "user",
      responseSchema: accountsListResponseSchema,
    },
    {
      method: "POST",
      path: "/accounts",
      summary: "Create a new trading account with opening balance event",
      tags: ["Accounts"],
      auth: "user",
      bodySchema: createAccountBodySchema,
      responseSchema: accountDetailResponseSchema,
    },
    {
      method: "PATCH",
      path: "/accounts/{id}",
      summary: "Update a trading account and log balance_events when balance changes",
      tags: ["Accounts"],
      auth: "user",
      bodySchema: updateAccountBodySchema,
      responseSchema: accountDetailResponseSchema,
    },
    {
      method: "DELETE",
      path: "/accounts/{id}",
      summary: "Archive a trading account",
      tags: ["Accounts"],
      auth: "user",
    },
    {
      method: "POST",
      path: "/sync",
      summary: "Synchronize local-first trading accounts and balance events (LWW)",
      tags: ["Sync", "Accounts"],
      auth: "user",
      bodySchema: syncBodySchema,
      responseSchema: syncResponseSchema,
    },
  ],
  navItems: [
    {
      id: "accounts",
      label: "Accounts",
      href: "/accounts",
      order: 2,
    },
  ],
};
