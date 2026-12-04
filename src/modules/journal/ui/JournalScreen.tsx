"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  ArrowLeftIcon,
  BanIcon,
  BookOpenIcon,
  CheckCircle2Icon,
  PlayIcon,
  ShieldCheckIcon,
  WalletIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { accountsStore, fetchClientAuthStatus } from "@/modules/accounts/client";
import { computeTradePnlFromSnapshot } from "@/modules/journal/pnl";
import { journalStore } from "@/modules/journal/client";
import type { TradeRecord, TradeStatus } from "@/modules/journal/types";
import { formatLotSize, parseDecimalInput } from "@/modules/risk-calculator/ui/parseNumber";

type TradeFilter = "all" | TradeStatus;

const SERVER_JOURNAL_SNAPSHOT = journalStore.getSnapshot();

function formatQuote(value: number, digits: number): string {
  const clamped = Math.max(0, Math.min(digits, 8));
  return value.toFixed(clamped);
}

function formatDateShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function JournalScreen() {
  const journalState = useSyncExternalStore(
    (listener) => journalStore.subscribe(listener),
    () => journalStore.getSnapshot(),
    () => SERVER_JOURNAL_SNAPSHOT
  );

  const [cloudSynced, setCloudSynced] = useState(false);
  const [filter, setFilter] = useState<TradeFilter>("all");
  const [closingId, setClosingId] = useState<string | null>(null);
  const [exitPriceStr, setExitPriceStr] = useState("");
  const [feesStr, setFeesStr] = useState("0");
  const [closeError, setCloseError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function init() {
      await Promise.all([accountsStore.hydrateFromLocalDb(), journalStore.hydrateFromLocalDb()]);
      const authStatus = await fetchClientAuthStatus();
      if (!active) return;

      if (authStatus.authenticated) {
        setCloudSynced(true);
        await Promise.all([accountsStore.syncWithServer(), journalStore.syncWithServer()]);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, []);

  const counts = useMemo(() => {
    let planned = 0;
    let open = 0;
    let closed = 0;
    let cancelled = 0;
    for (const item of journalState.trades) {
      if (item.status === "planned") planned += 1;
      else if (item.status === "open") open += 1;
      else if (item.status === "closed") closed += 1;
      else cancelled += 1;
    }
    return {
      all: journalState.trades.length,
      planned,
      open,
      closed,
      cancelled,
    };
  }, [journalState.trades]);

  const filteredTrades = useMemo(() => {
    if (filter === "all") return journalState.trades;
    return journalState.trades.filter((t) => t.status === filter);
  }, [filter, journalState.trades]);

  function openCloseForm(trade: TradeRecord) {
    setClosingId(trade.id);
    setExitPriceStr(String(trade.tp));
    setFeesStr("0");
    setCloseError(null);
  }

  async function handleConfirmClose(trade: TradeRecord) {
    const exitPrice = parseDecimalInput(exitPriceStr);
    const fees = feesStr.trim() === "" ? 0 : parseDecimalInput(feesStr);

    if (exitPrice === null || exitPrice <= 0) {
      setCloseError("Enter a valid positive exit price.");
      return;
    }
    if (fees === null || fees < 0) {
      setCloseError("Fees must be 0 or greater.");
      return;
    }

    await journalStore.closeTrade(trade.id, { exitPrice, fees }, { syncToServer: cloudSynced });

    setClosingId(null);
    setCloseError(null);
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-3 px-3 py-3 sm:py-5">
      {/* Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link
            href="/calculator"
            data-testid="back-to-calculator-link"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <ArrowLeftIcon className="size-3.5" />
            Calc
          </Link>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-foreground">Trade Journal</h1>
            <p className="text-[11px] text-muted-foreground">
              Planned setups, exits &amp; P&amp;L log
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href="/specs"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <ShieldCheckIcon className="size-3 text-muted-foreground" />
            Specs
          </Link>
          <Link
            href="/accounts"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <WalletIcon className="size-3 text-muted-foreground" />
            Accounts
          </Link>
        </div>
      </header>

      {/* Filter Tabs */}
      <section className="grid grid-cols-5 gap-1 text-[11px]">
        {(
          [
            { id: "all", label: `All (${counts.all})` },
            { id: "planned", label: `Plan (${counts.planned})` },
            { id: "open", label: `Open (${counts.open})` },
            { id: "closed", label: `Closed (${counts.closed})` },
            { id: "cancelled", label: `Skip (${counts.cancelled})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`journal-filter-${tab.id}`}
            onClick={() => setFilter(tab.id)}
            className={cn(
              "rounded-md border px-1 py-1.5 font-medium transition-colors",
              filter === tab.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
          </button>
        ))}
      </section>

      {/* Trade List */}
      <section className="space-y-2.5 pb-6" data-testid="journal-trades-list">
        {filteredTrades.length === 0 ? (
          <div
            data-testid="journal-empty-state"
            className="space-y-2 rounded-lg border border-dashed border-border p-5 text-center"
          >
            <BookOpenIcon className="mx-auto size-6 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">
              No saved trades in this view yet. Calculate a setup and tap{" "}
              <span className="font-semibold text-foreground">Save plan</span>.
            </p>
            <Link
              href="/calculator"
              className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            >
              Open Calculator
            </Link>
          </div>
        ) : (
          filteredTrades.map((trade) => {
            const digits = trade.calcSnapshot.digits ?? 5;
            const formattedLots = formatLotSize(
              trade.lots,
              trade.calcSnapshot.output.rawLots > 0 ? 0.01 : 0.01
            );
            const isClosing = closingId === trade.id;

            let previewPnl: number | null = null;
            if (isClosing) {
              const parsedExit = parseDecimalInput(exitPriceStr);
              const parsedFees = feesStr.trim() === "" ? 0 : parseDecimalInput(feesStr);
              if (parsedExit && parsedExit > 0 && parsedFees !== null && parsedFees >= 0) {
                try {
                  previewPnl = computeTradePnlFromSnapshot({
                    direction: trade.direction,
                    entry: trade.entry,
                    exitPrice: parsedExit,
                    lots: trade.lots,
                    fees: parsedFees,
                    snapshot: {
                      contractSize: trade.calcSnapshot.contractSize,
                      fxRateUsed: trade.calcSnapshot.fxRateUsed,
                    },
                  });
                } catch {
                  previewPnl = null;
                }
              }
            }

            return (
              <article
                key={trade.id}
                data-testid={`trade-card-${trade.id}`}
                className="space-y-2 rounded-lg border border-border bg-card/60 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-bold text-foreground">
                        {trade.symbol}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "border-0 px-1.5 py-0 text-[10px] font-semibold",
                          trade.direction === "LONG"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-rose-500/20 text-rose-300"
                        )}
                      >
                        {trade.direction}
                      </Badge>
                      <Badge
                        variant="outline"
                        data-testid={`trade-status-${trade.id}`}
                        className={cn(
                          "px-1.5 py-0 text-[10px] uppercase",
                          trade.status === "planned"
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                            : trade.status === "open"
                              ? "border-blue-500/40 bg-blue-500/10 text-blue-300"
                              : trade.status === "closed"
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                                : "border-border bg-muted text-muted-foreground"
                        )}
                      >
                        {trade.status}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {trade.accountName} ({trade.accountCcy}) · {formatDateShort(trade.plannedAt)}
                      {trade.calcSnapshot.brokerProfileName
                        ? ` · ${trade.calcSnapshot.brokerProfileName}`
                        : ""}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="font-mono text-base font-bold text-foreground tabular-nums">
                      {formattedLots} lots
                    </div>
                    <div className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      R:R 1:{trade.rr.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 rounded-md bg-background/60 p-2 font-mono text-[11px] tabular-nums">
                  <div>
                    <div className="text-[10px] text-muted-foreground">Entry</div>
                    <div>{formatQuote(trade.entry, digits)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Stop Loss</div>
                    <div className="text-rose-300">{formatQuote(trade.sl, digits)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Take Profit</div>
                    <div className="text-emerald-300">{formatQuote(trade.tp, digits)}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="font-mono tabular-nums">
                    Risk: {trade.riskAmount.toFixed(2)} {trade.accountCcy} (
                    {trade.riskPercent.toFixed(2)}%)
                  </span>

                  {trade.status === "closed" && trade.pnl !== null && trade.pnl !== undefined && (
                    <span
                      data-testid={`trade-pnl-${trade.id}`}
                      className={cn(
                        "font-mono text-xs font-bold tabular-nums",
                        trade.pnl >= 0 ? "text-emerald-400" : "text-rose-400"
                      )}
                    >
                      {trade.pnl >= 0 ? "+" : ""}
                      {trade.pnl.toFixed(2)} {trade.accountCcy}
                    </span>
                  )}
                </div>

                {trade.status === "closed" && trade.exitPrice !== null && (
                  <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    Closed @ {formatQuote(trade.exitPrice ?? trade.entry, digits)}
                    {trade.fees > 0 ? ` · Fees ${trade.fees.toFixed(2)} ${trade.accountCcy}` : ""}
                  </div>
                )}

                {/* Actions for planned / open trades */}
                {(trade.status === "planned" || trade.status === "open") && (
                  <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border pt-2">
                    {trade.status === "planned" && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid={`mark-open-${trade.id}`}
                          onClick={() =>
                            void journalStore.updateStatus(trade.id, "open", {
                              syncToServer: cloudSynced,
                            })
                          }
                          className="h-7 gap-1 px-2 text-xs"
                        >
                          <PlayIcon className="size-3" />
                          Mark Open
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          data-testid={`cancel-trade-${trade.id}`}
                          onClick={() =>
                            void journalStore.updateStatus(trade.id, "cancelled", {
                              syncToServer: cloudSynced,
                            })
                          }
                          className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                        >
                          <BanIcon className="size-3" />
                          Cancel
                        </Button>
                      </>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      data-testid={`close-trade-${trade.id}`}
                      onClick={() => (isClosing ? setClosingId(null) : openCloseForm(trade))}
                      className="h-7 gap-1 px-2.5 text-xs"
                    >
                      <CheckCircle2Icon className="size-3" />
                      {isClosing ? "Hide" : "Close Trade"}
                    </Button>
                  </div>
                )}

                {isClosing && (
                  <div
                    data-testid={`close-form-${trade.id}`}
                    className="space-y-2 rounded-md border border-border bg-background/80 p-2.5"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">Exit Price *</Label>
                        <Input
                          data-testid={`exit-price-input-${trade.id}`}
                          inputMode="decimal"
                          value={exitPriceStr}
                          onChange={(e) => {
                            setExitPriceStr(e.target.value);
                            setCloseError(null);
                          }}
                          className="h-8 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">
                          Fees ({trade.accountCcy})
                        </Label>
                        <Input
                          data-testid={`fees-input-${trade.id}`}
                          inputMode="decimal"
                          value={feesStr}
                          onChange={(e) => {
                            setFeesStr(e.target.value);
                            setCloseError(null);
                          }}
                          className="h-8 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </div>

                    {previewPnl !== null && (
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground">Estimated Net P&amp;L</span>
                        <span
                          data-testid={`preview-pnl-${trade.id}`}
                          className={cn(
                            "font-mono font-semibold tabular-nums",
                            previewPnl >= 0 ? "text-emerald-400" : "text-rose-400"
                          )}
                        >
                          {previewPnl >= 0 ? "+" : ""}
                          {previewPnl.toFixed(2)} {trade.accountCcy}
                        </span>
                      </div>
                    )}

                    {closeError && <p className="text-[11px] text-destructive">{closeError}</p>}

                    <div className="flex justify-end gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setClosingId(null)}
                        className="h-7 px-2 text-xs"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        data-testid={`confirm-close-${trade.id}`}
                        onClick={() => void handleConfirmClose(trade)}
                        className="h-7 px-3 text-xs"
                      >
                        Confirm Close
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </main>
  );
}
