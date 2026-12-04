"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  BookmarkCheckIcon,
  BookmarkPlusIcon,
  BookOpenIcon,
  CheckIcon,
  CopyIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  WalletIcon,
  WifiIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  accountsStore,
  fetchClientAuthStatus,
  selectActiveAccount,
} from "@/modules/accounts/client";
import type { TradingAccount } from "@/modules/accounts/types";
import {
  brokerProfilesStore,
  makeOverrideKey,
  resolveEffectiveInstrument,
  selectActiveBrokerProfile,
} from "@/modules/broker-profiles/client";
import type { EffectiveCatalogInstrument } from "@/modules/broker-profiles/types";
import { catalogStore } from "@/modules/instruments/client/catalogStore";
import type { CreateInstrumentBody } from "@/modules/instruments/schemas";
import type { CatalogInstrument } from "@/modules/instruments/types";

const AccountWizardDialog = dynamic(
  () => import("@/modules/accounts/ui/AccountWizardDialog").then((m) => m.AccountWizardDialog),
  { ssr: false }
);
const InstrumentSpecDialog = dynamic(
  () => import("@/modules/instruments/ui/InstrumentSpecDialog").then((m) => m.InstrumentSpecDialog),
  { ssr: false }
);
import {
  computeRateAgeMs,
  formatConversionRate,
  formatRateAge,
  fxStore,
  type LiveTickUpdate,
  normalizeOverridePairKey,
  pullLivePrice,
  type StreamConnectionStatus,
  subscribeBinanceTicker,
} from "@/modules/prices/client";
import {
  calculateRisk,
  createFxLookup,
  detectTradeDirection,
  isUsdParityCurrency,
  resolveFxCurrency,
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
const SERVER_FX_SNAPSHOT = fxStore.getSnapshot();
const SERVER_ACCOUNTS_SNAPSHOT = accountsStore.getSnapshot();
const SERVER_PROFILES_SNAPSHOT = brokerProfilesStore.getSnapshot();

function formatQuotePrice(price: number, digits: number): string {
  const clampedDigits = Math.max(0, Math.min(digits, 8));
  return price.toFixed(clampedDigits);
}

function accountToStrings(account: TradingAccount): {
  balance: string;
  currency: string;
  leverage: string;
  riskMode: RiskMode;
  riskValue: string;
} {
  return {
    balance: String(account.balance),
    currency: account.currency,
    leverage: String(account.leverage),
    riskMode: account.defaultRiskMode,
    riskValue: String(account.defaultRiskValue),
  };
}

export function CalculatorScreen() {
  const catalog = useSyncExternalStore(
    (listener) => catalogStore.subscribe(listener),
    () => catalogStore.getSnapshot(),
    () => SERVER_SNAPSHOT
  );

  const fxState = useSyncExternalStore(
    (listener) => fxStore.subscribe(listener),
    () => fxStore.getSnapshot(),
    () => SERVER_FX_SNAPSHOT
  );

  const accountsState = useSyncExternalStore(
    (listener) => accountsStore.subscribe(listener),
    () => accountsStore.getSnapshot(),
    () => SERVER_ACCOUNTS_SNAPSHOT
  );

  const profilesState = useSyncExternalStore(
    (listener) => brokerProfilesStore.subscribe(listener),
    () => brokerProfilesStore.getSnapshot(),
    () => SERVER_PROFILES_SNAPSHOT
  );

  const activeAccount = selectActiveAccount(accountsState);
  const activeProfile = selectActiveBrokerProfile(profilesState);

  const [symbol, setSymbol] = useState<string>(DEFAULT_SYMBOL);
  const [balanceStr, setBalanceStr] = useState<string>(DEFAULT_CALCULATOR_ACCOUNT.balance);
  const [accountCcy, setAccountCcy] = useState<string>(DEFAULT_CALCULATOR_ACCOUNT.currency);
  const [leverageStr, setLeverageStr] = useState<string>(DEFAULT_CALCULATOR_ACCOUNT.leverage);
  const [riskMode, setRiskMode] = useState<RiskMode>(DEFAULT_CALCULATOR_ACCOUNT.riskMode);
  const [riskValueStr, setRiskValueStr] = useState<string>(DEFAULT_CALCULATOR_ACCOUNT.riskValue);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [specDraft, setSpecDraft] = useState<CreateInstrumentBody | null>(null);
  const [cloudSyncedUser, setCloudSyncedUser] = useState(false);

  const [entryStr, setEntryStr] = useState<string>("");
  const [slStr, setSlStr] = useState<string>("");
  const [tpStr, setTpStr] = useState<string>("");
  const [manualFxDrafts, setManualFxDrafts] = useState<Record<string, string>>({});
  const [invertManualPair, setInvertManualPair] = useState(false);
  const [fxPanelOpen, setFxPanelOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(0);

  const [liveTick, setLiveTick] = useState<LiveTickUpdate | null>(null);
  const [wsStatus, setWsStatus] = useState<StreamConnectionStatus>("closed");
  const [isPullingPrice, setIsPullingPrice] = useState(false);
  const [priceStatus, setPriceStatus] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);

  const [copied, setCopied] = useState(false);
  const [planSaved, setPlanSaved] = useState(false);

  // Prevent async Dexie hydration from overwriting fields the user already started typing into.
  const dirtyRef = useRef({
    account: false,
    symbol: false,
    levels: false,
  });

  const lastAppliedAccountIdRef = useRef<string | null>(null);
  const committedBalanceRef = useRef<number | null>(null);

  const entryInputRef = useRef<HTMLInputElement>(null);
  const slInputRef = useRef<HTMLInputElement>(null);
  const tpInputRef = useRef<HTMLInputElement>(null);
  const riskInputRef = useRef<HTMLInputElement>(null);

  const baseSelectedInstrument: CatalogInstrument = useMemo(() => {
    return (
      catalog.bySymbol.get(symbol) ??
      catalog.bySymbol.get(DEFAULT_SYMBOL) ??
      catalog.instruments[0]!
    );
  }, [catalog, symbol]);

  const activeOverride = profilesState.overrideMap.get(
    makeOverrideKey(activeProfile.id, baseSelectedInstrument.symbol)
  );

  const selectedInstrument: EffectiveCatalogInstrument = useMemo(
    () =>
      resolveEffectiveInstrument(
        baseSelectedInstrument,
        activeOverride,
        activeProfile.id,
        activeProfile.isDefault
      ),
    [activeOverride, activeProfile.id, activeProfile.isDefault, baseSelectedInstrument]
  );

  // Hydrate catalog + Dexie saved account, broker profiles & levels in background on mount.
  useEffect(() => {
    let active = true;

    async function hydrate() {
      await Promise.all([
        catalogStore.initSync(),
        accountsStore.hydrateFromLocalDb(),
        brokerProfilesStore.hydrateFromLocalDb(),
      ]);
      const [savedAccount, savedSymbol] = await Promise.all([
        loadCalculatorAccount(),
        loadLastSymbol(),
      ]);

      if (!active) return;

      const hydratedActiveAccount = selectActiveAccount(accountsStore.getSnapshot());
      if (hydratedActiveAccount && !dirtyRef.current.account) {
        const mapped = accountToStrings(hydratedActiveAccount);
        setBalanceStr(mapped.balance);
        setAccountCcy(mapped.currency);
        setLeverageStr(mapped.leverage);
        setRiskMode(mapped.riskMode);
        setRiskValueStr(mapped.riskValue);
        lastAppliedAccountIdRef.current = hydratedActiveAccount.id;
        committedBalanceRef.current = hydratedActiveAccount.balance;
      } else if (savedAccount && !dirtyRef.current.account) {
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
      if (active && savedLevels && !dirtyRef.current.levels) {
        setEntryStr(savedLevels.entry);
        setSlStr(savedLevels.sl);
        setTpStr(savedLevels.tp);
      }

      const authStatus = await fetchClientAuthStatus();
      if (!active) return;
      if (authStatus.authenticated) {
        setCloudSyncedUser(true);
        const [syncRes] = await Promise.all([
          accountsStore.syncWithServer(),
          catalogStore.syncUserInstruments(),
          brokerProfilesStore.syncWithServer(),
        ]);
        if (active && syncRes.synced && !dirtyRef.current.account) {
          const syncedActive = selectActiveAccount(accountsStore.getSnapshot());
          if (syncedActive) {
            const mapped = accountToStrings(syncedActive);
            setBalanceStr(mapped.balance);
            setAccountCcy(mapped.currency);
            setLeverageStr(mapped.leverage);
            setRiskMode(mapped.riskMode);
            setRiskValueStr(mapped.riskValue);
            lastAppliedAccountIdRef.current = syncedActive.id;
            committedBalanceRef.current = syncedActive.balance;
          }
        }
      }
    }

    let stopFxRefresh: (() => void) | null = null;
    const bootTimer = window.setTimeout(() => {
      if (!active) return;
      void hydrate();
      stopFxRefresh = fxStore.startBackgroundRefresh();
    }, 0);
    const clockTimer = window.setInterval(() => setNowMs(Date.now()), 5_000);

    return () => {
      active = false;
      window.clearTimeout(bootTimer);
      stopFxRefresh?.();
      window.clearInterval(clockTimer);
    };
  }, []);

  useEffect(() => {
    if (fxState.asOf) {
      setNowMs(Date.now());
    }
  }, [fxState.asOf]);

  // Direct browser Binance WebSocket for crypto pairs; updates preview tick without overwriting Entry input.
  useEffect(() => {
    setPriceStatus(null);
    setLiveTick((prev) => (prev?.symbol === selectedInstrument.symbol ? prev : null));

    const binanceSymbol = selectedInstrument.binanceSymbol;
    if (!binanceSymbol) {
      setWsStatus("closed");
      return;
    }

    const unsubscribe = subscribeBinanceTicker(selectedInstrument.symbol, binanceSymbol, {
      onTick: (tick) => setLiveTick(tick),
      onStatus: (status) => setWsStatus(status),
    });

    return () => {
      unsubscribe();
    };
  }, [selectedInstrument.binanceSymbol, selectedInstrument.symbol]);

  const applyAccountToInputs = useCallback((account: TradingAccount) => {
    const mapped = accountToStrings(account);
    setBalanceStr(mapped.balance);
    setAccountCcy(mapped.currency);
    setLeverageStr(mapped.leverage);
    setRiskMode(mapped.riskMode);
    setRiskValueStr(mapped.riskValue);
    lastAppliedAccountIdRef.current = account.id;
    committedBalanceRef.current = account.balance;
    dirtyRef.current.account = false;
  }, []);

  useEffect(() => {
    if (activeAccount && activeAccount.id !== lastAppliedAccountIdRef.current) {
      applyAccountToInputs(activeAccount);
    }
  }, [activeAccount, applyAccountToInputs]);

  const persistAccount = useCallback(
    (
      next: {
        balance: string;
        currency: string;
        leverage: string;
        riskMode: RiskMode;
        riskValue: string;
      },
      options?: { autoSync?: boolean }
    ) => {
      void saveCalculatorAccount(next);

      const currentActive = selectActiveAccount(accountsStore.getSnapshot());
      if (!currentActive) return;

      const parsedBal = parseDecimalInput(next.balance);
      const parsedLev = parseDecimalInput(next.leverage);
      const parsedRiskVal = parseDecimalInput(next.riskValue);

      const patch: {
        balance?: number;
        currency?: string;
        leverage?: number;
        defaultRiskMode?: RiskMode;
        defaultRiskValue?: number;
      } = {};

      if (parsedBal !== null && parsedBal > 0) {
        patch.balance = parsedBal;
      }
      if (/^[A-Za-z]{3}$/.test(next.currency.trim())) {
        patch.currency = next.currency.trim().toUpperCase();
      }
      if (parsedLev !== null && parsedLev >= 1 && parsedLev <= 5000) {
        patch.leverage = Math.round(parsedLev);
      }
      patch.defaultRiskMode = next.riskMode;
      if (
        parsedRiskVal !== null &&
        parsedRiskVal > 0 &&
        (next.riskMode === "amount" || parsedRiskVal <= 100)
      ) {
        patch.defaultRiskValue = parsedRiskVal;
      }

      void accountsStore.updateAccount(currentActive.id, patch, {
        recordBalanceEvent: false,
        autoSync: options?.autoSync ?? true,
      });
    },
    []
  );

  const handleBalanceBlur = useCallback(() => {
    const currentActive = selectActiveAccount(accountsStore.getSnapshot());
    const parsedBal = parseDecimalInput(balanceStr);
    if (!currentActive || parsedBal === null || parsedBal <= 0) {
      return;
    }

    const previous = committedBalanceRef.current ?? currentActive.balance;
    if (Number(parsedBal.toFixed(2)) !== Number(previous.toFixed(2))) {
      committedBalanceRef.current = Number(parsedBal.toFixed(2));
      void accountsStore.commitBalanceAuditEvent(
        currentActive.id,
        previous,
        parsedBal,
        "adjustment",
        "Inline calculator balance adjustment"
      );
    }
  }, [balanceStr]);

  const handleSelectActiveAccount = useCallback(
    async (accountId: string) => {
      const updated = await accountsStore.setActiveAccount(accountId);
      if (updated) {
        applyAccountToInputs(updated);
      }
    },
    [applyAccountToInputs]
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

  const availableCurrencies = useMemo(() => {
    const base: string[] = [...ACCOUNT_CURRENCIES];
    const upper = accountCcy.trim().toUpperCase();
    if (upper && !base.includes(upper)) {
      base.push(upper);
    }
    return base;
  }, [accountCcy]);

  const quoteFxCcy = resolveFxCurrency(selectedInstrument.quoteCcy);
  const accountFxCcy = resolveFxCurrency(accountCcy);
  const needsFxConversion = quoteFxCcy !== accountFxCcy;
  const activeFxPair = needsFxConversion
    ? normalizeOverridePairKey(quoteFxCcy, accountFxCcy)
    : null;
  const inverseFxPair = needsFxConversion
    ? normalizeOverridePairKey(accountFxCcy, quoteFxCcy)
    : null;

  const hasActiveManualFx = useMemo(() => {
    if (!activeFxPair || !inverseFxPair) return false;
    return (
      typeof fxState.manualOverrides[activeFxPair] === "number" ||
      typeof fxState.manualOverrides[inverseFxPair] === "number"
    );
  }, [activeFxPair, fxState.manualOverrides, inverseFxPair]);

  const fxLookup = useMemo(
    () => createFxLookup(fxState.rates, fxState.manualOverrides),
    [fxState.manualOverrides, fxState.rates]
  );

  const activeConversionRate = useMemo(() => {
    if (!needsFxConversion) return 1;
    return fxLookup(selectedInstrument.quoteCcy, accountCcy);
  }, [accountCcy, fxLookup, needsFxConversion, selectedInstrument.quoteCcy]);

  const fxAgeMs = useMemo(() => {
    if (hasActiveManualFx) {
      return 0;
    }
    return nowMs > 0 ? computeRateAgeMs(fxState.asOf, nowMs) : undefined;
  }, [fxState.asOf, hasActiveManualFx, nowMs]);

  const displayManualPair =
    activeFxPair && inverseFxPair ? (invertManualPair ? inverseFxPair : activeFxPair) : null;

  const handleManualFxChange = useCallback(
    (pair: string, rawVal: string, altPair?: string | null) => {
      setManualFxDrafts((prev) => ({ ...prev, [pair]: rawVal }));
      if (altPair && fxState.manualOverrides[altPair] !== undefined) {
        void fxStore.setManualOverride(altPair, null);
      }
      if (rawVal.trim() === "") {
        void fxStore.setManualOverride(pair, null);
        return;
      }
      const parsed = parseDecimalInput(rawVal);
      if (parsed !== null && parsed > 0) {
        void fxStore.setManualOverride(pair, parsed);
      }
    },
    [fxState.manualOverrides]
  );

  const handleFlipManualPair = useCallback(() => {
    setInvertManualPair((prev) => !prev);
  }, []);

  const handleClearManualFx = useCallback((pair: string, altPair?: string | null) => {
    setManualFxDrafts((prev) => {
      const next = { ...prev };
      delete next[pair];
      if (altPair) delete next[altPair];
      return next;
    });
    void fxStore.setManualOverride(pair, null);
    if (altPair) {
      void fxStore.setManualOverride(altPair, null);
    }
  }, []);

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
      fxAgeMs,
    });
  }, [
    accountCcy,
    fxAgeMs,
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

  async function handleSavePlan() {
    if (
      calcResult?.ok !== true ||
      parsedEntry === null ||
      parsedSl === null ||
      parsedTp === null ||
      parsedBalance === null ||
      parsedLeverage === null ||
      parsedRisk === null
    ) {
      return;
    }

    const { journalStore } = await import("@/modules/journal/client");
    await journalStore.savePlan(
      {
        tradingAccountId: activeAccount?.id ?? null,
        instrumentId: selectedInstrument.id ?? `seed:${selectedInstrument.symbol}`,
        symbol: selectedInstrument.symbol,
        direction: calcResult.data.direction,
        entry: parsedEntry,
        sl: parsedSl,
        tp: parsedTp,
        lots: calcResult.data.lots,
        riskAmount: Number(calcResult.data.actualRisk.toFixed(2)),
        riskPercent: Number(calcResult.data.actualRiskPercent.toFixed(4)),
        rr: Number(calcResult.data.rr.toFixed(4)),
        calcSnapshot: {
          symbol: selectedInstrument.symbol,
          instrumentName: selectedInstrument.name,
          accountName: activeAccount?.name ?? "Quick local account",
          accountCcy,
          balanceAtPlan: parsedBalance,
          leverage: Math.round(parsedLeverage),
          riskMode,
          riskValue: parsedRisk,
          contractSize: selectedInstrument.contractSize,
          pipSize: selectedInstrument.pipSize,
          digits: selectedInstrument.digits,
          quoteCcy: selectedInstrument.quoteCcy,
          fxRateUsed: calcResult.data.fxRateUsed,
          brokerProfileId: activeProfile.id,
          brokerProfileName: activeProfile.name,
          output: calcResult.data,
        },
      },
      { syncToServer: cloudSyncedUser }
    );

    setPlanSaved(true);
    window.setTimeout(() => setPlanSaved(false), 2000);
  }

  async function handlePullLivePrice() {
    dirtyRef.current.levels = true;

    const currentTs = Date.now();
    if (
      selectedInstrument.binanceSymbol &&
      liveTick &&
      liveTick.symbol === selectedInstrument.symbol &&
      wsStatus === "live" &&
      currentTs - Date.parse(liveTick.asOf) < 15_000
    ) {
      const formatted = formatQuotePrice(liveTick.price, selectedInstrument.digits);
      updateLevels(formatted, slStr, tpStr);
      setPriceStatus({
        kind: "ok",
        message: `${selectedInstrument.symbol} ${formatted} (${formatRateAge(liveTick.asOf, currentTs)} · Binance WS)`,
      });
      return;
    }

    setIsPullingPrice(true);
    try {
      const result = await pullLivePrice(selectedInstrument.symbol);
      if (result.ok) {
        const formatted = formatQuotePrice(result.quote.price, selectedInstrument.digits);
        updateLevels(formatted, slStr, tpStr);
        setPriceStatus({
          kind: "ok",
          message: `${result.quote.symbol} ${formatted} (${formatRateAge(result.quote.asOf, Date.now())} · ${result.quote.source})`,
        });
      } else {
        setPriceStatus({
          kind: "error",
          message: result.message,
        });
      }
    } finally {
      setIsPullingPrice(false);
    }
  }

  const hasCachedFx = Object.keys(fxState.rates).length > 0;
  const fxAgeLabel = fxState.asOf && nowMs > 0 ? formatRateAge(fxState.asOf, nowMs) : null;
  const isUsdParity = isUsdParityCurrency(selectedInstrument.quoteCcy);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-2 px-3 py-2.5 sm:py-4">
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex items-center gap-1.5">
          <h1 className="whitespace-nowrap text-sm font-semibold tracking-tight text-foreground">
            Waleed Trading Zone
          </h1>
          <button
            type="button"
            data-testid="fx-status-pill"
            onClick={() => setFxPanelOpen((open) => !open)}
            title="View FX freshness or set manual FX override"
            className={cn(
              "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors",
              fxState.error
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                fxState.error ? "bg-amber-400" : "bg-emerald-400"
              )}
              aria-hidden="true"
            />
            {fxState.error
              ? hasCachedFx && fxAgeLabel
                ? `FX ${fxAgeLabel}`
                : "FX Offline"
              : fxAgeLabel
                ? `FX ${fxAgeLabel}`
                : fxState.isRefreshing
                  ? "FX Syncing"
                  : "Sync-Free Calc"}
          </button>
        </div>
        <div className="flex items-center gap-1">
          <Link
            href="/specs"
            data-testid="specs-nav-link"
            title="Broker profiles & verify specs"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <ShieldCheckIcon className="size-3 text-muted-foreground" />
            Specs
          </Link>
          <Link
            href="/journal"
            data-testid="journal-nav-link"
            title="Trade journal & saved plans"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <BookOpenIcon className="size-3 text-muted-foreground" />
            Journal
          </Link>
          <Link
            href="/accounts"
            data-testid="accounts-nav-link"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <WalletIcon className="size-3 text-muted-foreground" />
            Accounts
            <span
              className={cn(
                "size-1.5 rounded-full",
                cloudSyncedUser ? "bg-emerald-400" : "bg-muted-foreground/60"
              )}
              aria-hidden="true"
            />
          </Link>
          {(entryStr || slStr || tpStr) && (
            <button
              type="button"
              aria-label="Clear entry, stop loss, and take profit"
              title="Clear levels"
              onClick={() => updateLevels("", "", "")}
              className="inline-flex h-7 items-center justify-center rounded-md px-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RotateCcwIcon className="size-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Instrument Picker + Spec summary */}
      <section className="space-y-1">
        <InstrumentPicker
          selected={selectedInstrument}
          syncToServer={cloudSyncedUser}
          onSelect={handleSelectInstrument}
          onEditSpec={(draft) => setSpecDraft(draft)}
        />
        <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
          <button
            type="button"
            data-testid="edit-spec-button"
            onClick={() =>
              setSpecDraft({
                symbol: selectedInstrument.symbol,
                name: selectedInstrument.name,
                assetClass: selectedInstrument.assetClass,
                ...(selectedInstrument.baseCcy ? { baseCcy: selectedInstrument.baseCcy } : {}),
                quoteCcy: selectedInstrument.quoteCcy,
                contractSize: selectedInstrument.contractSize,
                pipSize: selectedInstrument.pipSize,
                digits: selectedInstrument.digits,
                volumeMin: selectedInstrument.volumeMin,
                volumeStep: selectedInstrument.volumeStep,
                volumeMax: selectedInstrument.volumeMax,
                leverageCap: selectedInstrument.leverageCap ?? null,
                yahooSymbol: selectedInstrument.yahooSymbol ?? null,
                binanceSymbol: selectedInstrument.binanceSymbol ?? null,
                source: selectedInstrument.source,
                verified: selectedInstrument.verified,
              })
            }
            className="truncate text-left underline decoration-border underline-offset-2 transition-colors hover:text-foreground"
            title="Edit instrument specs or mark verified"
          >
            CS {selectedInstrument.contractSize.toLocaleString()} · Pip {selectedInstrument.pipSize}{" "}
            · Step {selectedInstrument.volumeStep}
          </button>
          <div className="flex shrink-0 items-center gap-1.5">
            {isUsdParity && (
              <span
                data-testid="usdt-parity-note"
                className="rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground"
              >
                USDT ≈ USD 1:1
              </span>
            )}
            {needsFxConversion ? (
              <button
                type="button"
                data-testid="toggle-fx-override"
                onClick={() => setFxPanelOpen((open) => !open)}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors",
                  hasActiveManualFx
                    ? "bg-amber-500/15 text-amber-300"
                    : "bg-muted/70 text-foreground hover:bg-muted"
                )}
              >
                <SlidersHorizontalIcon className="size-2.5" />
                {quoteFxCcy}/{accountFxCcy}{" "}
                {activeConversionRate !== null ? formatConversionRate(activeConversionRate) : "—"}
                {hasActiveManualFx ? " · Manual" : ""}
              </button>
            ) : (
              <span className="uppercase">{selectedInstrument.quoteCcy} quote</span>
            )}
          </div>
        </div>
      </section>

      {/* Active Account Selector + Broker Profile Selector */}
      <section className="space-y-1.5">
        <div className="flex h-6 items-center justify-between gap-1.5 px-0.5 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5">
            {accountsState.accounts.length > 0 ? (
              <>
                <select
                  aria-label="Active trading account"
                  data-testid="active-account-select"
                  value={activeAccount?.id ?? ""}
                  onChange={(e) => void handleSelectActiveAccount(e.target.value)}
                  className="h-6 max-w-36 truncate rounded border border-border bg-card px-1.5 text-[11px] font-medium text-foreground outline-none focus-visible:border-ring"
                >
                  {accountsState.accounts.map((acc) => (
                    <option
                      key={acc.id}
                      value={acc.id}
                      className="bg-popover text-popover-foreground"
                    >
                      {acc.name} ({acc.currency})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid="calculator-new-account-button"
                  onClick={() => setWizardOpen(true)}
                  className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded border border-border bg-card px-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <PlusIcon className="size-3" />
                  New
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="calculator-new-account-button"
                onClick={() => setWizardOpen(true)}
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-border bg-card px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
              >
                <PlusIcon className="size-3" />
                Setup account
              </button>
            )}
          </div>

          <div className="flex min-w-0 items-center gap-1">
            <select
              aria-label="Active broker profile"
              data-testid="calculator-broker-profile-select"
              value={activeProfile.id}
              onChange={(e) => void brokerProfilesStore.setActiveProfile(e.target.value)}
              className="h-6 max-w-36 truncate rounded border border-border bg-card px-1.5 text-[11px] font-medium text-foreground outline-none focus-visible:border-ring"
              title="Switch broker profile"
            >
              {profilesState.profiles.map((profile) => (
                <option
                  key={profile.id}
                  value={profile.id}
                  className="bg-popover text-popover-foreground"
                >
                  {profile.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-[1.2fr_0.85fr_0.95fr] gap-2">
          <div className="space-y-1">
            <Label htmlFor="balance-input" className="text-[11px] text-muted-foreground">
              Balance *
            </Label>
            <Input
              id="balance-input"
              data-testid="balance-input"
              inputMode="decimal"
              value={balanceStr}
              aria-invalid={parsedBalance === null || parsedBalance <= 0}
              onChange={(e) => {
                dirtyRef.current.account = true;
                const val = e.target.value;
                setBalanceStr(val);
                persistAccount(
                  {
                    balance: val,
                    currency: accountCcy,
                    leverage: leverageStr,
                    riskMode,
                    riskValue: riskValueStr,
                  },
                  { autoSync: false }
                );
              }}
              onBlur={handleBalanceBlur}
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
              {availableCurrencies.map((ccy) => (
                <option key={ccy} value={ccy} className="bg-popover text-popover-foreground">
                  {ccy}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="leverage-input" className="text-[11px] text-muted-foreground">
              Leverage *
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
                aria-invalid={parsedLeverage === null || parsedLeverage < 1}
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
        </div>
      </section>

      {/* Mandatory Price Levels */}
      <section className="space-y-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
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
              {liveTick && liveTick.symbol === selectedInstrument.symbol && (
                <span
                  data-testid="live-ws-tick"
                  className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300"
                >
                  <WifiIcon className="size-2.5" />
                  {formatQuotePrice(liveTick.price, selectedInstrument.digits)}
                </span>
              )}
            </div>

            <button
              type="button"
              data-testid="pull-live-price-button"
              disabled={isPullingPrice}
              onClick={() => void handlePullLivePrice()}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              <RefreshCwIcon className={cn("size-3", isPullingPrice && "animate-spin")} />
              {isPullingPrice ? "Pulling..." : "Pull live price"}
            </button>
          </div>
          <Input
            ref={entryInputRef}
            id="entry-input"
            data-testid="entry-input"
            inputMode="decimal"
            enterKeyHint="next"
            value={entryStr}
            onChange={(e) => {
              setPriceStatus(null);
              updateLevels(e.target.value, slStr, tpStr);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                slInputRef.current?.focus();
              }
            }}
            placeholder={selectedInstrument.assetClass === "forex" ? "1.1000" : "Entry price"}
            className="h-11 font-mono text-base tabular-nums"
          />
          {priceStatus && (
            <div
              data-testid="price-status-message"
              className={cn(
                "flex items-center justify-between gap-2 rounded-md px-2 py-1 text-[11px]",
                priceStatus.kind === "error"
                  ? "border border-amber-500/40 bg-amber-500/10 text-amber-200"
                  : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              )}
            >
              <span>{priceStatus.message}</span>
            </div>
          )}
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
            aria-invalid={
              parsedRisk === null || parsedRisk <= 0 || (riskMode === "percent" && parsedRisk > 100)
            }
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

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              size="lg"
              variant="outline"
              data-testid="save-plan-button"
              disabled={calcResult?.ok !== true}
              onClick={() => void handleSavePlan()}
              className="h-11 shrink-0 gap-1.5 px-3 text-xs font-medium"
            >
              {planSaved ? (
                <>
                  <BookmarkCheckIcon className="size-4 text-emerald-400" />
                  Saved
                </>
              ) : (
                <>
                  <BookmarkPlusIcon className="size-4" />
                  Save plan
                </>
              )}
            </Button>

            <Button
              type="button"
              size="lg"
              data-testid="copy-lot-button"
              disabled={!formattedLots}
              onClick={() => void handleCopyLots()}
              className="h-11 shrink-0 gap-1.5 px-3.5 font-medium"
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

          {calcResult.error.code === "FX_UNAVAILABLE" &&
            calcResult.error.missingPair &&
            (() => {
              const missingPair = calcResult.error.missingPair;
              const targetPair = displayManualPair ?? missingPair;
              const altPair = targetPair === activeFxPair ? inverseFxPair : activeFxPair;
              return (
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    data-testid="flip-fx-pair-button"
                    onClick={handleFlipManualPair}
                    title="Swap currency pair direction (e.g. JPY/USD ↔ USD/JPY)"
                    className="shrink-0 rounded border border-red-400/40 bg-background/40 px-1.5 py-1 font-mono text-[11px] text-red-100 hover:bg-background/70"
                  >
                    {targetPair} ⇄
                  </button>
                  <Input
                    id="manual-fx-input"
                    data-testid="manual-fx-input"
                    inputMode="decimal"
                    value={
                      manualFxDrafts[targetPair] ??
                      (fxState.manualOverrides[targetPair] !== undefined
                        ? String(fxState.manualOverrides[targetPair])
                        : "")
                    }
                    onChange={(e) => handleManualFxChange(targetPair, e.target.value, altPair)}
                    placeholder={
                      targetPair.startsWith("JPY/")
                        ? "e.g. 0.00666"
                        : targetPair.endsWith("/JPY")
                          ? "e.g. 150"
                          : "Enter rate (e.g. 0.9)"
                    }
                    className="h-8 bg-background/70 font-mono text-xs text-foreground"
                  />
                </div>
              );
            })()}
        </div>
      )}

      {/* FX Freshness / Provider Degradation Notice & Manual FX Override Drawer */}
      {(fxPanelOpen || (needsFxConversion && fxState.error)) &&
        !(calcResult?.ok === false && calcResult.error.code === "FX_UNAVAILABLE") && (
          <div
            data-testid="fx-panel"
            className="space-y-2 rounded-lg border border-border bg-card/80 px-3 py-2 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-medium text-foreground">FX Conversion</span>{" "}
                <span className="text-[11px] text-muted-foreground">
                  {fxState.source
                    ? `(${fxState.source}${fxAgeLabel ? ` · ${fxAgeLabel}` : ""})`
                    : "(no cached snapshot yet)"}
                </span>
              </div>
              <button
                type="button"
                data-testid="refresh-fx-button"
                disabled={fxState.isRefreshing}
                onClick={() => void fxStore.refreshFromServer()}
                className="inline-flex h-6 items-center gap-1 rounded border border-border px-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <RefreshCwIcon className={cn("size-3", fxState.isRefreshing && "animate-spin")} />
                Refresh
              </button>
            </div>

            {fxState.error && (
              <div
                data-testid="fx-provider-warning"
                className="flex items-start gap-1.5 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-200"
              >
                <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-amber-400" />
                <span>{fxState.error}</span>
              </div>
            )}

            {activeFxPair && displayManualPair && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="flip-fx-pair-button"
                  onClick={handleFlipManualPair}
                  title="Swap currency pair direction (e.g. JPY/USD ↔ USD/JPY)"
                  className="shrink-0 rounded border border-border bg-background/50 px-1.5 py-1 font-mono text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {displayManualPair} ⇄
                </button>
                <Input
                  id="manual-fx-override-input"
                  data-testid="manual-fx-input"
                  inputMode="decimal"
                  value={
                    manualFxDrafts[displayManualPair] ??
                    (fxState.manualOverrides[displayManualPair] !== undefined
                      ? String(fxState.manualOverrides[displayManualPair])
                      : "")
                  }
                  onChange={(e) =>
                    handleManualFxChange(
                      displayManualPair,
                      e.target.value,
                      displayManualPair === activeFxPair ? inverseFxPair : activeFxPair
                    )
                  }
                  placeholder={
                    activeConversionRate !== null
                      ? formatConversionRate(
                          invertManualPair ? 1 / activeConversionRate : activeConversionRate
                        )
                      : displayManualPair.endsWith("/JPY")
                        ? "e.g. 150"
                        : "e.g. 0.00666"
                  }
                  className="h-8 bg-background/70 font-mono text-xs text-foreground"
                />
                {hasActiveManualFx && (
                  <button
                    type="button"
                    data-testid="clear-manual-fx-button"
                    onClick={() => handleClearManualFx(activeFxPair, inverseFxPair)}
                    className="h-8 shrink-0 rounded border border-border px-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    Auto
                  </button>
                )}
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

      {wizardOpen && (
        <AccountWizardDialog
          open={wizardOpen}
          onOpenChange={setWizardOpen}
          onCreated={(acc) => applyAccountToInputs(acc)}
        />
      )}
      {specDraft !== null && (
        <InstrumentSpecDialog
          draft={specDraft}
          syncToServer={cloudSyncedUser}
          onClose={() => setSpecDraft(null)}
          onSaved={(saved) => {
            void brokerProfilesStore.upsertOverride(
              activeProfile.id,
              { ...(saved.id ? { id: saved.id } : {}), symbol: saved.symbol },
              {
                contractSize: saved.contractSize,
                pipSize: saved.pipSize,
                digits: saved.digits,
                volumeMin: saved.volumeMin,
                volumeStep: saved.volumeStep,
                volumeMax: saved.volumeMax,
                leverageCap: saved.leverageCap ?? null,
                verified: saved.verified,
              },
              { syncToServer: cloudSyncedUser }
            );
            handleSelectInstrument(saved);
          }}
        />
      )}
    </main>
  );
}
