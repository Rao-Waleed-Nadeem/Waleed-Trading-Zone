"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  CloudIcon,
  CloudOffIcon,
  LogOutIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
  WalletIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ConfiguredOAuthProviders } from "@/core/auth/providers";
import { cn } from "@/lib/utils";
import { formatRateAge } from "@/modules/prices/client";
import { parseDecimalInput } from "@/modules/risk-calculator/ui/parseNumber";
import {
  accountsStore,
  type AuthStatusSnapshot,
  fetchClientAuthStatus,
  selectActiveAccount,
  signInWithOAuthProvider,
  signOutSession,
} from "../client";
import type { BalanceEventReason, TradingAccount } from "../types";
import { AccountWizardDialog } from "./AccountWizardDialog";

const SERVER_ACCOUNTS_SNAPSHOT = accountsStore.getSnapshot();

interface AccountsScreenProps {
  initialProviders: ConfiguredOAuthProviders;
}

export function AccountsScreen({ initialProviders }: AccountsScreenProps) {
  const accountsState = useSyncExternalStore(
    (listener) => accountsStore.subscribe(listener),
    () => accountsStore.getSnapshot(),
    () => SERVER_ACCOUNTS_SNAPSHOT
  );

  const [authStatus, setAuthStatus] = useState<AuthStatusSnapshot>({
    authenticated: false,
    user: null,
    providers: initialProviders,
    loading: true,
  });

  const [wizardOpen, setWizardOpen] = useState(false);
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [adjustAmountStr, setAdjustAmountStr] = useState("");
  const [adjustReason, setAdjustReason] = useState<BalanceEventReason>("deposit");
  const [adjustNote, setAdjustNote] = useState("");
  const [adjustError, setAdjustError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function init() {
      await accountsStore.hydrateFromLocalDb();
      const status = await fetchClientAuthStatus();
      if (!active) return;

      setAuthStatus({
        ...status,
        providers: {
          github: status.providers.github || initialProviders.github,
          google: status.providers.google || initialProviders.google,
        },
      });

      if (status.authenticated) {
        await accountsStore.syncWithServer();
      }
    }

    void init();

    return () => {
      active = false;
    };
  }, [initialProviders.github, initialProviders.google]);

  const activeAccount = selectActiveAccount(accountsState);

  async function handleBalanceSubmit(account: TradingAccount) {
    const parsed = parseDecimalInput(adjustAmountStr);
    if (parsed === null || parsed <= 0) {
      setAdjustError("Enter a positive amount.");
      return;
    }

    const signedDelta = adjustReason === "withdrawal" ? -Math.abs(parsed) : Math.abs(parsed);

    try {
      await accountsStore.recordBalanceChange(
        account.id,
        signedDelta,
        adjustReason,
        adjustNote.trim() || undefined
      );
      setAdjustingId(null);
      setAdjustAmountStr("");
      setAdjustNote("");
      setAdjustError(null);
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : "Failed to update balance.");
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-3 px-3 py-4 sm:py-6">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link
            href="/calculator"
            data-testid="back-to-calculator-link"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <ArrowLeftIcon className="size-3.5" />
            Calc
          </Link>
          <h1 className="text-base font-semibold tracking-tight text-foreground">
            Trading Accounts
          </h1>
        </div>

        <Button
          type="button"
          size="sm"
          data-testid="open-wizard-button"
          onClick={() => setWizardOpen(true)}
          className="h-8 gap-1"
        >
          <PlusIcon className="size-3.5" />
          New Account
        </Button>
      </header>

      {/* Auth & Cloud Sync Card */}
      <section
        data-testid="auth-sync-card"
        className="space-y-2.5 rounded-xl border border-border bg-card p-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {authStatus.authenticated ? (
              <CloudIcon className="size-4 shrink-0 text-emerald-400" />
            ) : (
              <CloudOffIcon className="size-4 shrink-0 text-muted-foreground" />
            )}
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-foreground">
                {authStatus.authenticated
                  ? authStatus.user?.name || authStatus.user?.email || "Signed in"
                  : "Local-Only Mode"}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {authStatus.authenticated
                  ? accountsState.lastSyncedAt
                    ? `Synced ${formatRateAge(accountsState.lastSyncedAt)}`
                    : "Cloud sync active"
                  : "Saved offline on this device"}
              </div>
            </div>
          </div>

          {authStatus.authenticated && (
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="sync-now-button"
                disabled={accountsState.isSyncing}
                onClick={() => void accountsStore.syncWithServer()}
                className="h-7 px-2 text-xs"
              >
                <RefreshCwIcon
                  className={cn("mr-1 size-3", accountsState.isSyncing && "animate-spin")}
                />
                Sync
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                data-testid="signout-button"
                onClick={() => void signOutSession()}
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                <LogOutIcon className="size-3.5" />
              </Button>
            </div>
          )}
        </div>

        {!authStatus.authenticated && (
          <div className="space-y-2 border-t border-border/70 pt-2">
            <p className="text-[11px] text-muted-foreground">
              Sign in to sync your trading accounts and balance history across phone & desktop.
            </p>
            <div className="flex flex-wrap gap-2">
              {authStatus.providers.github && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="signin-github-button"
                  onClick={() => void signInWithOAuthProvider("github")}
                  className="h-8 flex-1 text-xs"
                >
                  Sign in with GitHub
                </Button>
              )}
              {authStatus.providers.google && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="signin-google-button"
                  onClick={() => void signInWithOAuthProvider("google")}
                  className="h-8 flex-1 text-xs"
                >
                  Sign in with Google
                </Button>
              )}
              {!authStatus.providers.github && !authStatus.providers.google && (
                <div
                  data-testid="oauth-unconfigured-hint"
                  className="w-full rounded-md bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground"
                >
                  OAuth providers are not configured yet in env vars — local accounts continue to
                  work normally offline.
                </div>
              )}
            </div>
          </div>
        )}

        {accountsState.syncError && (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
            Sync paused ({accountsState.syncError}) — local changes remain saved.
          </div>
        )}
      </section>

      {/* Trading Accounts List */}
      <section className="space-y-2">
        {accountsState.accounts.length === 0 ? (
          <div
            data-testid="empty-accounts-state"
            className="space-y-2 rounded-xl border border-dashed border-border bg-card/50 p-5 text-center"
          >
            <WalletIcon className="mx-auto size-6 text-muted-foreground" />
            <div className="text-sm font-medium text-foreground">No saved accounts yet</div>
            <p className="text-xs text-muted-foreground">
              Create your broker or prop account once so the calculator auto-fills balance,
              currency, leverage, and default risk.
            </p>
            <Button
              type="button"
              size="sm"
              data-testid="empty-create-account-button"
              onClick={() => setWizardOpen(true)}
            >
              <PlusIcon className="mr-1 size-3.5" />
              Create First Account
            </Button>
          </div>
        ) : (
          accountsState.accounts.map((acc) => {
            const isActive = activeAccount?.id === acc.id;
            const isAdjusting = adjustingId === acc.id;

            return (
              <div
                key={acc.id}
                data-testid={`account-card-${acc.id}`}
                className={cn(
                  "space-y-2 rounded-xl border p-3 transition-colors",
                  isActive ? "border-primary/60 bg-primary/5" : "border-border bg-card"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-foreground">{acc.name}</span>
                      {isActive && (
                        <Badge className="h-4 border-0 bg-emerald-500/20 px-1.5 text-[10px] text-emerald-300">
                          Active
                        </Badge>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                      {acc.balance.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{" "}
                      {acc.currency} · 1:{acc.leverage} · Risk{" "}
                      {acc.defaultRiskMode === "percent"
                        ? `${acc.defaultRiskValue}%`
                        : `${acc.defaultRiskValue} ${acc.currency}`}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {!isActive && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid={`set-active-${acc.id}`}
                        onClick={() => void accountsStore.setActiveAccount(acc.id)}
                        className="h-7 px-2 text-[11px]"
                      >
                        <CheckCircle2Icon className="mr-1 size-3" />
                        Use
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      data-testid={`adjust-balance-toggle-${acc.id}`}
                      onClick={() => {
                        setAdjustingId(isAdjusting ? null : acc.id);
                        setAdjustError(null);
                      }}
                      className="h-7 px-2 text-[11px]"
                    >
                      Deposit / Adjust
                    </Button>
                    <button
                      type="button"
                      aria-label={`Archive ${acc.name}`}
                      data-testid={`archive-account-${acc.id}`}
                      onClick={() => void accountsStore.archiveAccount(acc.id)}
                      className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                  </div>
                </div>

                {isAdjusting && (
                  <div className="space-y-2 border-t border-border/70 pt-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      {(["deposit", "withdrawal", "adjustment"] as const).map((reasonOption) => (
                        <button
                          key={reasonOption}
                          type="button"
                          onClick={() => setAdjustReason(reasonOption)}
                          className={cn(
                            "h-7 rounded border text-[11px] font-medium capitalize",
                            adjustReason === reasonOption
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-muted-foreground"
                          )}
                        >
                          {reasonOption}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <Label htmlFor={`adj-amt-${acc.id}`} className="sr-only">
                          Amount
                        </Label>
                        <Input
                          id={`adj-amt-${acc.id}`}
                          data-testid="adjust-balance-amount-input"
                          inputMode="decimal"
                          value={adjustAmountStr}
                          onChange={(e) => setAdjustAmountStr(e.target.value)}
                          placeholder={`Amount (${acc.currency})`}
                          className="h-8 font-mono text-xs"
                        />
                      </div>
                      <Input
                        value={adjustNote}
                        onChange={(e) => setAdjustNote(e.target.value)}
                        placeholder="Note (optional)"
                        className="h-8 flex-1 text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        data-testid="adjust-balance-submit-button"
                        onClick={() => void handleBalanceSubmit(acc)}
                        className="h-8 text-xs"
                      >
                        Apply
                      </Button>
                    </div>
                    {adjustError && <p className="text-[11px] text-red-400">{adjustError}</p>}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* Balance Events History */}
      {accountsState.balanceEvents.length > 0 && (
        <section
          data-testid="balance-events-section"
          className="space-y-1.5 rounded-xl border border-border bg-card/60 p-3"
        >
          <h2 className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
            Balance Events
          </h2>
          <ul className="divide-y divide-border/60 text-xs">
            {accountsState.balanceEvents.slice(0, 10).map((ev) => {
              const accName =
                accountsState.accounts.find((a) => a.id === ev.tradingAccountId)?.name ?? "Account";
              const sign = ev.delta >= 0 ? "+" : "";
              return (
                <li key={ev.id} className="flex items-center justify-between gap-2 py-1.5">
                  <div className="min-w-0">
                    <span className="font-medium text-foreground">{accName}</span>{" "}
                    <span className="rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground capitalize">
                      {ev.reason}
                    </span>
                    {ev.note && (
                      <div className="truncate text-[11px] text-muted-foreground">{ev.note}</div>
                    )}
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <div className={ev.delta >= 0 ? "text-emerald-400" : "text-rose-400"}>
                      {sign}
                      {ev.delta.toFixed(2)}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      Bal {ev.balanceAfter.toFixed(2)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <AccountWizardDialog open={wizardOpen} onOpenChange={setWizardOpen} />
    </main>
  );
}
