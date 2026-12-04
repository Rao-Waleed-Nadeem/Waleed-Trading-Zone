"use client";

import { useEffect, useState } from "react";
import { CheckCircle2Icon, SlidersHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  catalogStore,
  type CatalogInstrument,
  type CreateInstrumentBody,
} from "@/modules/instruments";
import type { AssetClass } from "@/modules/risk-calculator/engine";
import { parseDecimalInput } from "@/modules/risk-calculator/ui/parseNumber";

const ASSET_CLASSES: readonly AssetClass[] = [
  "forex",
  "metal",
  "index",
  "energy",
  "crypto",
  "stock",
  "etf",
  "commodity",
];

export interface InstrumentSpecDialogProps {
  draft: CreateInstrumentBody | null;
  syncToServer?: boolean;
  onClose: () => void;
  onSaved?: (instrument: CatalogInstrument) => void;
}

export function InstrumentSpecDialog({
  draft,
  syncToServer = false,
  onClose,
  onSaved,
}: InstrumentSpecDialogProps) {
  const [symbol, setSymbol] = useState("");
  const [name, setName] = useState("");
  const [assetClass, setAssetClass] = useState<AssetClass>("stock");
  const [baseCcy, setBaseCcy] = useState("");
  const [quoteCcy, setQuoteCcy] = useState("USD");
  const [contractSizeStr, setContractSizeStr] = useState("1");
  const [pipSizeStr, setPipSizeStr] = useState("0.01");
  const [digitsStr, setDigitsStr] = useState("2");
  const [volumeMinStr, setVolumeMinStr] = useState("1");
  const [volumeStepStr, setVolumeStepStr] = useState("1");
  const [volumeMaxStr, setVolumeMaxStr] = useState("10000");
  const [leverageCapStr, setLeverageCapStr] = useState("");
  const [yahooSymbol, setYahooSymbol] = useState("");
  const [binanceSymbol, setBinanceSymbol] = useState("");
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!draft) return;
    setSymbol(draft.symbol);
    setName(draft.name);
    setAssetClass(draft.assetClass);
    setBaseCcy(draft.baseCcy ?? "");
    setQuoteCcy(draft.quoteCcy);
    setContractSizeStr(String(draft.contractSize));
    setPipSizeStr(String(draft.pipSize));
    setDigitsStr(String(draft.digits));
    setVolumeMinStr(String(draft.volumeMin));
    setVolumeStepStr(String(draft.volumeStep));
    setVolumeMaxStr(String(draft.volumeMax));
    setLeverageCapStr(draft.leverageCap ? String(draft.leverageCap) : "");
    setYahooSymbol(draft.yahooSymbol ?? "");
    setBinanceSymbol(draft.binanceSymbol ?? "");
    setVerified(Boolean(draft.verified));
    setError(null);
    setSaving(false);
  }, [draft]);

  async function handleSave() {
    if (!draft) return;

    const cleanSym = symbol.trim().toUpperCase();
    const cleanName = name.trim();
    const cleanQuote = quoteCcy.trim().toUpperCase();
    const cleanBase = baseCcy.trim().toUpperCase();

    if (!/^[A-Z0-9._-]{1,24}$/.test(cleanSym)) {
      setError("Symbol must be 1–24 letters, digits, or ._-");
      return;
    }
    if (!cleanName) {
      setError("Instrument name is required.");
      return;
    }
    if (!/^[A-Z0-9]{2,12}$/.test(cleanQuote)) {
      setError("Quote currency must be 2–12 uppercase letters/digits.");
      return;
    }

    const contractSize = parseDecimalInput(contractSizeStr);
    const pipSize = parseDecimalInput(pipSizeStr);
    const digitsRaw = parseDecimalInput(digitsStr);
    const volumeMin = parseDecimalInput(volumeMinStr);
    const volumeStep = parseDecimalInput(volumeStepStr);
    const volumeMax = parseDecimalInput(volumeMaxStr);
    const leverageCapRaw = leverageCapStr.trim() ? parseDecimalInput(leverageCapStr) : null;

    if (
      contractSize === null ||
      contractSize <= 0 ||
      pipSize === null ||
      pipSize <= 0 ||
      digitsRaw === null ||
      digitsRaw < 0 ||
      digitsRaw > 8 ||
      !Number.isInteger(digitsRaw) ||
      volumeMin === null ||
      volumeMin <= 0 ||
      volumeStep === null ||
      volumeStep <= 0 ||
      volumeMax === null ||
      volumeMax < volumeMin
    ) {
      setError("All contract/pip/volume spec values must be valid positive numbers (Max >= Min).");
      return;
    }

    if (leverageCapRaw !== null && (!Number.isInteger(leverageCapRaw) || leverageCapRaw < 1)) {
      setError("Leverage cap must be a positive integer.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const result = await catalogStore.saveInstrument(
        {
          symbol: cleanSym,
          name: cleanName,
          assetClass,
          ...(cleanBase ? { baseCcy: cleanBase } : {}),
          quoteCcy: cleanQuote,
          contractSize,
          pipSize,
          digits: digitsRaw,
          volumeMin,
          volumeStep,
          volumeMax,
          leverageCap: leverageCapRaw ?? null,
          yahooSymbol: yahooSymbol.trim() || null,
          binanceSymbol: binanceSymbol.trim() || null,
          source: draft.source,
          verified,
        },
        { syncToServer }
      );
      onSaved?.(result.instrument);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save instrument spec.");
      setSaving(false);
    }
  }

  return (
    <Dialog open={draft !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        data-testid="instrument-spec-dialog"
        className="max-h-[90dvh] overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm">
            <SlidersHorizontalIcon className="size-4 text-primary" />
            Instrument Specs &amp; Verification
          </DialogTitle>
          <DialogDescription className="text-xs">
            Confirm contract size, pip size, and lot limits against your broker&apos;s terminal.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="spec-symbol" className="text-[11px]">
                Symbol *
              </Label>
              <Input
                id="spec-symbol"
                data-testid="spec-symbol-input"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                className="h-9 font-mono text-xs uppercase"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="spec-class" className="text-[11px]">
                Asset Class *
              </Label>
              <select
                id="spec-class"
                data-testid="spec-asset-class-select"
                value={assetClass}
                onChange={(e) => setAssetClass(e.target.value as AssetClass)}
                className="h-9 w-full rounded-md border border-input bg-input/30 px-2 text-xs text-foreground"
              >
                {ASSET_CLASSES.map((cls) => (
                  <option key={cls} value={cls} className="bg-popover text-popover-foreground">
                    {cls}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-[1.4fr_0.6fr] gap-2">
            <div className="space-y-1">
              <Label htmlFor="spec-name" className="text-[11px]">
                Name *
              </Label>
              <Input
                id="spec-name"
                data-testid="spec-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="spec-quote" className="text-[11px]">
                Quote Ccy *
              </Label>
              <Input
                id="spec-quote"
                data-testid="spec-quote-input"
                value={quoteCcy}
                onChange={(e) => setQuoteCcy(e.target.value.toUpperCase())}
                className="h-9 font-mono text-xs uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="spec-contract" className="text-[11px]">
                Contract Size *
              </Label>
              <Input
                id="spec-contract"
                data-testid="spec-contract-size-input"
                inputMode="decimal"
                value={contractSizeStr}
                onChange={(e) => setContractSizeStr(e.target.value)}
                className="h-9 font-mono text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="spec-pip" className="text-[11px]">
                Pip Size *
              </Label>
              <Input
                id="spec-pip"
                data-testid="spec-pip-size-input"
                inputMode="decimal"
                value={pipSizeStr}
                onChange={(e) => setPipSizeStr(e.target.value)}
                className="h-9 font-mono text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="spec-digits" className="text-[11px]">
                Digits *
              </Label>
              <Input
                id="spec-digits"
                data-testid="spec-digits-input"
                inputMode="numeric"
                value={digitsStr}
                onChange={(e) => setDigitsStr(e.target.value)}
                className="h-9 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="spec-vmin" className="text-[11px]">
                Vol Min *
              </Label>
              <Input
                id="spec-vmin"
                data-testid="spec-volume-min-input"
                inputMode="decimal"
                value={volumeMinStr}
                onChange={(e) => setVolumeMinStr(e.target.value)}
                className="h-9 font-mono text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="spec-vstep" className="text-[11px]">
                Vol Step *
              </Label>
              <Input
                id="spec-vstep"
                data-testid="spec-volume-step-input"
                inputMode="decimal"
                value={volumeStepStr}
                onChange={(e) => setVolumeStepStr(e.target.value)}
                className="h-9 font-mono text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="spec-vmax" className="text-[11px]">
                Vol Max *
              </Label>
              <Input
                id="spec-vmax"
                data-testid="spec-volume-max-input"
                inputMode="decimal"
                value={volumeMaxStr}
                onChange={(e) => setVolumeMaxStr(e.target.value)}
                className="h-9 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="spec-lev-cap" className="text-[11px]">
                Lev Cap (opt)
              </Label>
              <Input
                id="spec-lev-cap"
                inputMode="numeric"
                value={leverageCapStr}
                onChange={(e) => setLeverageCapStr(e.target.value)}
                placeholder="none"
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="spec-yahoo" className="text-[11px]">
                Yahoo Sym
              </Label>
              <Input
                id="spec-yahoo"
                value={yahooSymbol}
                onChange={(e) => setYahooSymbol(e.target.value)}
                placeholder="AAPL"
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="spec-binance" className="text-[11px]">
                Binance Sym
              </Label>
              <Input
                id="spec-binance"
                value={binanceSymbol}
                onChange={(e) => setBinanceSymbol(e.target.value.toUpperCase())}
                placeholder="SOLUSDT"
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>

          <button
            type="button"
            data-testid="spec-verified-toggle"
            onClick={() => setVerified((prev) => !prev)}
            className={cn(
              "flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors",
              verified
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
            )}
          >
            <div>
              <div className="font-medium">
                {verified ? "Verified against broker" : "Mark spec verified"}
              </div>
              <div className="text-[11px] opacity-80">
                {verified
                  ? "Shown with verified badge on calculator"
                  : "Leave off until confirmed on your broker terminal"}
              </div>
            </div>
            <CheckCircle2Icon
              className={cn("size-4 shrink-0", verified ? "text-emerald-400" : "opacity-40")}
            />
          </button>

          {error && (
            <div
              role="alert"
              data-testid="spec-error"
              className="rounded-md border border-destructive/60 bg-destructive/15 px-2.5 py-1.5 text-red-200"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="spec-save-button"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {saving ? "Saving..." : "Save Instrument"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
