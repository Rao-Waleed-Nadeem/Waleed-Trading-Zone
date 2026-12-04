"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  CheckIcon,
  CopyIcon,
  RotateCcwIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { catalogStore, type CatalogInstrument } from "@/modules/instruments";
import {
  calculateRisk,
  createFxLookup,
  detectTradeDirection,
  type RiskMode,
} from "@/modules/risk-calculator/engine";
import {
  DEFAULT_CALCULATOR_ACCOUNT,
  DEFAULT_SYMBOL,
  loadCalculatorAccount,
  loadInstrumentLevels,
  loadLastSymbol,
  saveCalculatorAccount,
  saveInstrumentLevels,
  saveLastSymbol,
} from "./calculatorStorage";
import { InstrumentPicker } from "./InstrumentPicker";
import { formatLotSize, formatMoney, parseDecimalInput } from "./parseNumber";

const RISK_CHIPS = ["0.25", "0.5", "1", "2"] as const;
const ACCOUNT_CURRENCIES = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "NZD", "PKR"] as const;

const SERVER_SNAPSHOT = catalogStore.getSnapshot();

export function CalculatorScreen() {
  const catalog = useSyncExternalStore(
    (listener) => catalogStore.subscribe(listener),
    () => catalogStore.getSnapshot(),
    () => SERVER_SNAPSHOT
  );

  const [symbol, setSymbol] = useState<string>(DEFAULT_SYMBOL);
  const [balanceStr, setBalanceStr] = useState<string>(DEFAULT_CALCULATOR_ACCOUNT.balance);
  const [accountCcy, setAccountCcy] = useState<string>(DEFAULT_CALCULATOR_ACCOUNT.currency);
  const [leverageStr, setLeverageStr] = useState<string>(DEFAULT_CALCULATOR_ACCOUNT.leverage);
  const [riskMode, setRiskMode] = useState<RiskMode>(DEFAULT_CALCULATOR_ACCOUNT.riskMode);
  const [riskValueStr, setRiskValueStr] = useState<string>(DEFAULT_CALCULATOR_ACCOUNT.riskValue);

  const [entryStr, setEntryStr] = useState<string>("");
  const [slStr, setSlStr] = useState<string>("");
  const [tpStr, setTpStr] = useState<string>("");
  const [manualFxRates, setManualFxRates] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);

  // Prevent async Dexie hydration from overwriting fields the user already started typing into.
  const dirtyRef = useRef({
    account: false,
    symbol: false,
    levels: false,
  });

  const entryInputRef = useRef<HTMLInputElement>(null);
  const slInputRef = useRef<HTMLInputElement>(null);
  const tpInputRef = useRef<HTMLInputElement>(null);
  const riskInputRef = useRef<HTMLInputElement>(null);

  const selectedInstrument: CatalogInstrument = useMemo(() => {
    return (
      catalog.bySymbol.get(symbol) ??
      catalog.bySymbol.get(DEFAULT_SYMBOL) ??
      catalog.instruments[0]!
    );
  }, [catalog, symbol]);

  // Hydrate catalog + Dexie saved account & levels in background on mount.
  useEffect(() => {
    let active = true;

    async function hydrate() {
      await catalogStore.initSync();
      const [savedAccount, savedSymbol] = await Promise.all([
        loadCalculatorAccount(),
        loadLastSymbol(),
      ]);

      if (!active) return;

      if (savedAccount && !dirtyRef.current.account) {
        setBalanceStr(savedAccount.balance);
        setAccountCcy(savedAccount.currency);
        setLeverageStr(savedAccount.leverage);
        setRiskMode(savedAccount.riskMode);
        setRiskValueStr(savedAccount.riskValue);
      }

      const targetSymbol = savedSymbol && !dirtyRef.current.symbol ? savedSymbol : DEFAULT_SYMBOL;
      if (savedSymbol && !dirtyRef.current.symbol) {
        setSymbol(savedSymbol);
      }

      const savedLevels = await loadInstrumentLevels(targetSymbol);
      if (!active || !savedLevels || dirtyRef.current.levels) return;

      setEntryStr(savedLevels.entry);
      setSlStr(savedLevels.sl);
      setTpStr(savedLevels.tp);
    }

    void hydrate();

    return () => {
      active = false;
    };
  }, []);

  const persistAccount = useCallback(
    (next: {
      balance: string;
      currency: string;
      leverage: string;
      riskMode: RiskMode;
      riskValue: string;
    }) => {
      void saveCalculatorAccount(next);
    },
    []
  );

  const handleSelectInstrument = useCallback((nextInstrument: CatalogInstrument) => {
    dirtyRef.current.symbol = true;
    dirtyRef.current.levels = false;
    setSymbol(nextInstrument.symbol);
    void saveLastSymbol(nextInstrument.symbol);

    void loadInstrumentLevels(nextInstrument.symbol).then((saved) => {
      if (dirtyRef.current.levels) return;
      if (saved) {
        setEntryStr(saved.entry);
        setSlStr(saved.sl);
        setTpStr(saved.tp);
      } else {
        setEntryStr("");
        setSlStr("");
        setTpStr("");
      }
    });
  }, []);

  const updateLevels = useCallback(
    (nextEntry: string, nextSl: string, nextTp: string) => {
      dirtyRef.current.levels = true;
      setEntryStr(nextEntry);
      setSlStr(nextSl);
      setTpStr(nextTp);
      void saveInstrumentLevels(selectedInstrument.symbol, {
        entry: nextEntry,
        sl: nextSl,
        tp: nextTp,
      });
    },
    [selectedInstrument.symbol]
  );

  const handleRiskModeSwitch = useCallback(
    (nextMode: RiskMode) => {
      if (nextMode === riskMode) return;
      dirtyRef.current.account = true;

      const bal = parseDecimalInput(balanceStr);
      const currentVal = parseDecimalInput(riskValueStr);
      let nextValStr = riskValueStr;

      if (bal && bal > 0 && currentVal && currentVal > 0) {
        const converted =
          nextMode === "amount" ? (bal * currentVal) / 100 : (currentVal / bal) * 100;
        nextValStr = Number(converted.toFixed(2)).toString();
      }

      setRiskMode(nextMode);
      setRiskValueStr(nextValStr);
      persistAccount({
        balance: balanceStr,
        currency: accountCcy,
        leverage: leverageStr,
        riskMode: nextMode,
        riskValue: nextValStr,
      });
    },
    [accountCcy, balanceStr, leverageStr, persistAccount, riskMode, riskValueStr]
  );

  const parsedBalance = parseDecimalInput(balanceStr);
  const parsedLeverage = parseDecimalInput(leverageStr);
  const parsedRisk = parseDecimalInput(riskValueStr);
  const parsedEntry = parseDecimalInput(entryStr);
  const parsedSl = parseDecimalInput(slStr);
  const parsedTp = parseDecimalInput(tpStr);

  const missingMandatory: string[] = [];
  if (parsedBalance === null) missingMandatory.push("Balance");
  if (parsedLeverage === null) missingMandatory.push("Leverage");
  if (parsedRisk === null) missingMandatory.push("Risk");
  if (parsedEntry === null) missingMandatory.push("Entry");
  if (parsedSl === null) missingMandatory.push("Stop Loss");
  if (parsedTp === null) missingMandatory.push("Take Profit");

  const parsedManualFx = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [pair, rawRate] of Object.entries(manualFxRates)) {
      const parsed = parseDecimalInput(rawRate);
      if (parsed !== null && parsed > 0) {
        out[pair] = parsed;
      }
    }
    return out;
  }, [manualFxRates]);

  const fxLookup = useMemo(() => createFxLookup({}, parsedManualFx), [parsedManualFx]);

  const calcResult = useMemo(() => {
    if (
      parsedBalance === null ||
      parsedLeverage === null ||
      parsedRisk === null ||
      parsedEntry === null ||
      parsedSl === null ||
      parsedTp === null
    ) {
      return null;
    }

    return calculateRisk({
      accountCcy,
      balance: parsedBalance,
      leverage: parsedLeverage,
      riskMode,
      riskValue: parsedRisk,
      entry: parsedEntry,
      sl: parsedSl,
      tp: parsedTp,
      instrument: selectedInstrument,
      fx: fxLookup,
    });
  }, [
    accountCcy,
    fxLookup,
    parsedBalance,
    parsedEntry,
    parsedLeverage,
    parsedRisk,
    parsedSl,
    parsedTp,
    riskMode,
    selectedInstrument,
  ]);

  const previewDirection =
    parsedEntry !== null && parsedSl !== null && parsedTp !== null
      ? detectTradeDirection(parsedEntry, parsedSl, parsedTp)
      : null;

  const equivalentRiskHint = useMemo(() => {
    if (!parsedBalance || parsedBalance <= 0 || !parsedRisk || parsedRisk <= 0) {
      return null;
    }
    if (riskMode === "percent") {
      return `= ${formatMoney((parsedBalance * parsedRisk) / 100, accountCcy)}`;
    }
    return `= ${((parsedRisk / parsedBalance) * 100).toFixed(2)}%`;
  }, [accountCcy, parsedBalance, parsedRisk, riskMode]);

  const formattedLots =
    calcResult?.ok === true
      ? formatLotSize(calcResult.data.lots, selectedInstrument.volumeStep)
      : null;

  async function handleCopyLots() {
    if (!formattedLots) return;
    try {
      await navigator.clipboard.writeText(formattedLots);
      if (typeof navigator.vibrate === "function") {
        navigator.vibrate(15);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked in non-HTTPS or restricted context
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-2.5 px-3 py-3 sm:py-5">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-sm font-semibold tracking-tight text-foreground">
            Waleed Trading Zone
          </h1>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
            <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            Sync-Free Calc
          </span>
        </div>
        {(entryStr || slStr || tpStr) && (
          <button
            type="button"
            onClick={() => updateLevels("", "", "")}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <RotateCcwIcon className="size-3" />
            Clear
          </button>
        )}
      </header>

      {/* Instrument Picker + Spec summary */}
      <section className="space-y-1">
        <InstrumentPicker selected={selectedInstrument} onSelect={handleSelectInstrument} />
        <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground">
          <span>
            CS {selectedInstrument.contractSize.toLocaleString()} · Pip {selectedInstrument.pipSize}{" "}
            · Step {selectedInstrument.volumeStep}
          </span>
          <span className="uppercase">{selectedInstrument.quoteCcy} quote</span>
        </div>
      </section>

      {/* Temporary Manual Account Row (Balance / Ccy / Leverage) */}
      <section className="grid grid-cols-[1.2fr_0.85fr_0.95fr] gap-2">
        <div className="space-y-1">
          <Label htmlFor="balance-input" className="text-[11px] text-muted-foreground">
            Balance
          </Label>
          <Input
            id="balance-input"
            data-testid="balance-input"
            inputMode="decimal"
            value={balanceStr}
            onChange={(e) => {
              dirtyRef.current.account = true;
              const val = e.target.value;
              setBalanceStr(val);
              persistAccount({
                balance: val,
                currency: accountCcy,
                leverage: leverageStr,
                riskMode,
                riskValue: riskValueStr,
              });
            }}
            placeholder="1000"
            className="h-10 font-mono text-sm tabular-nums"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="currency-select" className="text-[11px] text-muted-foreground">
            Account Ccy
          </Label>
          <select
            id="currency-select"
            data-testid="currency-select"
            value={accountCcy}
            onChange={(e) => {
              dirtyRef.current.account = true;
              const val = e.target.value;
              setAccountCcy(val);
              persistAccount({
                balance: balanceStr,
                currency: val,
                leverage: leverageStr,
                riskMode,
                riskValue: riskValueStr,
              });
            }}
            className="h-10 w-full rounded-lg border border-input bg-input/30 px-2 font-mono text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {ACCOUNT_CURRENCIES.map((ccy) => (
              <option key={ccy} value={ccy} className="bg-popover text-popover-foreground">
                {ccy}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="leverage-input" className="text-[11px] text-muted-foreground">
            Leverage
          </Label>
          <div className="relative flex items-center">
            <span className="pointer-events-none absolute left-2.5 font-mono text-xs text-muted-foreground">
              1:
            </span>
            <Input
              id="leverage-input"
              data-testid="leverage-input"
              inputMode="decimal"
              value={leverageStr}
              onChange={(e) => {
                dirtyRef.current.account = true;
                const val = e.target.value;
                setLeverageStr(val);
                persistAccount({
                  balance: balanceStr,
                  currency: accountCcy,
                  leverage: val,
                  riskMode,
                  riskValue: riskValueStr,
                });
              }}
              placeholder="100"
              className="h-10 pl-6 font-mono text-sm tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* Mandatory Price Levels */}
      <section className="space-y-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <Label htmlFor="entry-input" className="text-[11px] text-muted-foreground">
              Entry Price *
            </Label>
            {previewDirection && (
              <span
                data-testid="direction-badge"
                className={cn(
                  "rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wider",
                  previewDirection === "LONG"
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-rose-500/15 text-rose-400"
                )}
              >
                {previewDirection}
              </span>
            )}
          </div>
          <Input
            ref={entryInputRef}
            id="entry-input"
            data-testid="entry-input"
            inputMode="decimal"
            enterKeyHint="next"
            value={entryStr}
            onChange={(e) => updateLevels(e.target.value, slStr, tpStr)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                slInputRef.current?.focus();
              }
            }}
            placeholder={selectedInstrument.assetClass === "forex" ? "1.1000" : "Entry price"}
            className="h-11 font-mono text-base tabular-nums"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="sl-input" className="text-[11px] text-muted-foreground">
              Stop Loss *
            </Label>
            <Input
              ref={slInputRef}
              id="sl-input"
              data-testid="sl-input"
              inputMode="decimal"
              enterKeyHint="next"
              value={slStr}
              onChange={(e) => updateLevels(entryStr, e.target.value, tpStr)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  tpInputRef.current?.focus();
                }
              }}
              placeholder={selectedInstrument.assetClass === "forex" ? "1.0950" : "Stop Loss"}
              aria-invalid={calcResult?.ok === false && calcResult.error.code === "INVALID_LEVELS"}
              className="h-11 font-mono text-base tabular-nums"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="tp-input" className="text-[11px] text-muted-foreground">
              Take Profit *
            </Label>
            <Input
              ref={tpInputRef}
              id="tp-input"
              data-testid="tp-input"
              inputMode="decimal"
              enterKeyHint="next"
              value={tpStr}
              onChange={(e) => updateLevels(entryStr, slStr, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  riskInputRef.current?.focus();
                }
              }}
              placeholder={selectedInstrument.assetClass === "forex" ? "1.1100" : "Take Profit"}
              aria-invalid={calcResult?.ok === false && calcResult.error.code === "INVALID_LEVELS"}
              className="h-11 font-mono text-base tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* Risk Controls */}
      <section className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="risk-input" className="text-[11px] text-muted-foreground">
            Risk
          </Label>
          {equivalentRiskHint && (
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {equivalentRiskHint}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex h-10 shrink-0 rounded-lg border border-input bg-muted/40 p-0.5">
            <button
              type="button"
              data-testid="risk-mode-percent"
              onClick={() => handleRiskModeSwitch("percent")}
              className={cn(
                "min-w-10 rounded-md px-2.5 text-sm font-semibold transition-colors",
                riskMode === "percent"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              %
            </button>
            <button
              type="button"
              data-testid="risk-mode-amount"
              onClick={() => handleRiskModeSwitch("amount")}
              className={cn(
                "min-w-10 rounded-md px-2.5 text-sm font-semibold transition-colors",
                riskMode === "amount"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              $
            </button>
          </div>

          <Input
            ref={riskInputRef}
            id="risk-input"
            data-testid="risk-input"
            inputMode="decimal"
            value={riskValueStr}
            onChange={(e) => {
              dirtyRef.current.account = true;
              const val = e.target.value;
              setRiskValueStr(val);
              persistAccount({
                balance: balanceStr,
                currency: accountCcy,
                leverage: leverageStr,
                riskMode,
                riskValue: val,
              });
            }}
            placeholder={riskMode === "percent" ? "1" : "10"}
            className="h-10 font-mono text-base tabular-nums"
          />
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {RISK_CHIPS.map((chip) => {
            const active = riskMode === "percent" && riskValueStr.trim() === chip;
            return (
              <button
                key={chip}
                type="button"
                data-testid={`risk-chip-${chip}`}
                onClick={() => {
                  dirtyRef.current.account = true;
                  setRiskMode("percent");
                  setRiskValueStr(chip);
                  persistAccount({
                    balance: balanceStr,
                    currency: accountCcy,
                    leverage: leverageStr,
                    riskMode: "percent",
                    riskValue: chip,
                  });
                }}
                className={cn(
                  "h-9 rounded-lg border font-mono text-xs font-semibold transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {chip}%
              </button>
            );
          })}
        </div>
      </section>

      {/* Big LOT SIZE Output Hero */}
      <section
        className={cn(
          "rounded-xl border p-3.5 transition-colors",
          calcResult?.ok === true
            ? calcResult.data.direction === "LONG"
              ? "border-emerald-500/35 bg-emerald-950/20"
              : "border-rose-500/35 bg-rose-950/20"
            : calcResult?.ok === false
              ? "border-destructive/50 bg-destructive/10"
              : "border-border bg-card"
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium tracking-wider uppercase text-muted-foreground">
                Lot Size
              </span>
              {calcResult?.ok === true && (
                <Badge
                  variant="outline"
                  className={cn(
                    "border-0 px-1.5 py-0 text-[10px] font-semibold",
                    calcResult.data.direction === "LONG"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-rose-500/20 text-rose-300"
                  )}
                >
                  {calcResult.data.direction}
                </Badge>
              )}
            </div>

            <div
              data-testid="lot-size-output"
              onClick={() => void handleCopyLots()}
              className="mt-0.5 cursor-pointer font-mono text-4xl font-bold tracking-tight text-foreground tabular-nums"
            >
              {formattedLots ?? "—"}
            </div>
          </div>

          <Button
            type="button"
            size="lg"
            data-testid="copy-lot-button"
            disabled={!formattedLots}
            onClick={() => void handleCopyLots()}
            className="h-11 shrink-0 gap-1.5 px-4 font-medium"
          >
            {copied ? (
              <>
                <CheckIcon className="size-4" />
                Copied
              </>
            ) : (
              <>
                <CopyIcon className="size-4" />
                Copy
              </>
            )}
          </Button>
        </div>
      </section>

      {/* Inline Validation / Missing Input / FX Error */}
      {missingMandatory.length > 0 && (
        <div
          data-testid="missing-inputs-hint"
          className="rounded-lg border border-border bg-card/70 px-3 py-2 text-xs text-muted-foreground"
        >
          Enter <span className="font-medium text-foreground">{missingMandatory.join(", ")}</span>{" "}
          to calculate lot size.
        </div>
      )}

      {calcResult?.ok === false && (
        <div
          role="alert"
          data-testid="calc-error"
          className="space-y-2 rounded-lg border border-destructive/60 bg-destructive/15 px-3 py-2 text-xs text-red-200"
        >
          <div className="flex items-start gap-2">
            <AlertCircleIcon className="mt-0.5 size-4 shrink-0 text-red-400" />
            <span>{calcResult.error.message}</span>
          </div>

          {calcResult.error.code === "FX_UNAVAILABLE" && calcResult.error.missingPair && (
            <div className="flex items-center gap-2 pt-0.5">
              <Label
                htmlFor="manual-fx-input"
                className="shrink-0 font-mono text-[11px] text-red-200"
              >
                {calcResult.error.missingPair}:
              </Label>
              <Input
                id="manual-fx-input"
                data-testid="manual-fx-input"
                inputMode="decimal"
                value={manualFxRates[calcResult.error.missingPair] ?? ""}
                onChange={(e) => {
                  const pair = calcResult.error.missingPair!;
                  const val = e.target.value;
                  setManualFxRates((prev) => ({ ...prev, [pair]: val }));
                }}
                placeholder="Enter rate (e.g. 0.9 or 0.00667)"
                className="h-8 bg-background/70 font-mono text-xs text-foreground"
              />
            </div>
          )}
        </div>
      )}

      {/* Warnings */}
      {calcResult?.ok === true && calcResult.data.warnings.length > 0 && (
        <div data-testid="calc-warnings" className="space-y-1">
          {calcResult.data.warnings.map((warning) => (
            <div
              key={warning.code}
              className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200"
            >
              <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-amber-400" />
              <span>{warning.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Key Stats Grid */}
      <section className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-border bg-card/60 px-2.5 py-2">
          <div className="text-[10px] text-muted-foreground">Risk</div>
          <div data-testid="stat-risk" className="font-mono text-xs font-semibold tabular-nums">
            {calcResult?.ok === true
              ? `${calcResult.data.actualRisk.toFixed(2)} ${accountCcy}`
              : "—"}
          </div>
          <div className="font-mono text-[10px] text-muted-foreground tabular-nums">
            {calcResult?.ok === true ? `${calcResult.data.actualRiskPercent.toFixed(2)}%` : "—"}
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card/60 px-2.5 py-2">
          <div className="text-[10px] text-muted-foreground">Reward</div>
          <div
            data-testid="stat-profit"
            className="font-mono text-xs font-semibold text-emerald-400 tabular-nums"
          >
            {calcResult?.ok === true
              ? `+${calcResult.data.potentialProfit.toFixed(2)} ${accountCcy}`
              : "—"}
          </div>
          <div
            data-testid="stat-rr"
            className="font-mono text-[10px] text-muted-foreground tabular-nums"
          >
            {calcResult?.ok === true ? `R:R 1:${calcResult.data.rr.toFixed(2)}` : "R:R —"}
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card/60 px-2.5 py-2">
          <div className="text-[10px] text-muted-foreground">
            SL / TP ({calcResult?.ok === true ? calcResult.data.pipUnitLabel : "pips"})
          </div>
          <div data-testid="stat-pips" className="font-mono text-xs font-semibold tabular-nums">
            {calcResult?.ok === true
              ? `${calcResult.data.slPips.toFixed(1)} / ${calcResult.data.tpPips.toFixed(1)}`
              : "—"}
          </div>
          <div
            data-testid="stat-margin"
            className="font-mono text-[10px] text-muted-foreground tabular-nums"
          >
            {calcResult?.ok === true ? `Margin ${calcResult.data.margin.toFixed(2)}` : "Margin —"}
          </div>
        </div>
      </section>
    </main>
  );
}
