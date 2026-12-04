"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  GlobeIcon,
  Loader2Icon,
  PlusIcon,
  SearchIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  catalogStore,
  type CatalogInstrument,
  type CreateInstrumentBody,
  defaultsFor,
  type LookupCandidate,
  searchInstrumentsOnline,
} from "@/modules/instruments";
import type { AssetClass } from "@/modules/risk-calculator/engine";

const ASSET_FILTERS: ReadonlyArray<{ label: string; value: AssetClass | "all" }> = [
  { label: "All", value: "all" },
  { label: "Forex", value: "forex" },
  { label: "Metals", value: "metal" },
  { label: "Indices", value: "index" },
  { label: "Energy", value: "energy" },
  { label: "Crypto", value: "crypto" },
  { label: "Stocks", value: "stock" },
  { label: "ETFs", value: "etf" },
];

function candidateToCreateBody(candidate: LookupCandidate): CreateInstrumentBody {
  return {
    symbol: candidate.symbol,
    name: candidate.name,
    assetClass: candidate.assetClass,
    ...(candidate.baseCcy ? { baseCcy: candidate.baseCcy } : {}),
    quoteCcy: candidate.quoteCcy,
    contractSize: candidate.proposedSpec.contractSize,
    pipSize: candidate.proposedSpec.pipSize,
    digits: candidate.proposedSpec.digits,
    volumeMin: candidate.proposedSpec.volumeMin,
    volumeStep: candidate.proposedSpec.volumeStep,
    volumeMax: candidate.proposedSpec.volumeMax,
    ...(candidate.proposedSpec.leverageCap
      ? { leverageCap: candidate.proposedSpec.leverageCap }
      : {}),
    yahooSymbol: candidate.yahooSymbol ?? null,
    binanceSymbol: candidate.binanceSymbol ?? null,
    source: candidate.source,
    verified: false,
  };
}

function buildManualFallbackDraft(rawQuery: string): CreateInstrumentBody {
  const symbol =
    rawQuery
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9._-]/g, "")
      .slice(0, 24) || "CUSTOM";
  const looksLikeForex = /^[A-Z]{6}$/.test(symbol) && !symbol.endsWith("USDT");
  const assetClass: AssetClass = looksLikeForex ? "forex" : "stock";
  const quoteCcy = looksLikeForex ? symbol.slice(3, 6) : "USD";
  const spec = defaultsFor(assetClass, symbol, quoteCcy);

  return {
    symbol,
    name: looksLikeForex ? `${symbol.slice(0, 3)}/${quoteCcy}` : symbol,
    assetClass,
    ...(looksLikeForex ? { baseCcy: symbol.slice(0, 3) } : {}),
    quoteCcy,
    ...spec,
    source: "manual",
    verified: false,
  };
}

export interface InstrumentPickerProps {
  selected: CatalogInstrument & { symbolAlias?: string | null };
  syncToServer?: boolean;
  onSelect: (instrument: CatalogInstrument) => void;
  onEditSpec?: (draft: CreateInstrumentBody) => void;
}

export function InstrumentPicker({
  selected,
  syncToServer = false,
  onSelect,
  onEditSpec,
}: InstrumentPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [assetFilter, setAssetFilter] = useState<AssetClass | "all">("all");
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [addingSymbol, setAddingSymbol] = useState<string | null>(null);
  const [lookupResults, setLookupResults] = useState<{
    query: string;
    candidates: LookupCandidate[];
    warnings?: string[];
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    return catalogStore.search(query, {
      assetClass: assetFilter === "all" ? undefined : assetFilter,
      limit: 30,
    });
  }, [query, assetFilter]);

  const trimmedQuery = query.trim();
  const normalizedUpperQuery = trimmedQuery.toUpperCase().replace(/\//g, "");
  const hasExactLocalMatch = useMemo(
    () =>
      normalizedUpperQuery.length > 0 &&
      results.some((item) => item.symbol === normalizedUpperQuery),
    [normalizedUpperQuery, results]
  );

  function resetDialogState() {
    setQuery("");
    setLookupResults(null);
    setLookupError(null);
    setIsLookingUp(false);
    setAddingSymbol(null);
  }

  function handleSelect(instrument: CatalogInstrument) {
    onSelect(instrument);
    setOpen(false);
    resetDialogState();
  }

  async function handleSearchOnline() {
    if (!trimmedQuery) return;
    setIsLookingUp(true);
    setLookupError(null);

    try {
      const res = await searchInstrumentsOnline(trimmedQuery);
      if (res.ok) {
        setLookupResults(res.data);
      } else {
        setLookupResults(null);
        setLookupError(res.message);
      }
    } finally {
      setIsLookingUp(false);
    }
  }

  async function handleAddCandidate(candidate: LookupCandidate) {
    setAddingSymbol(candidate.symbol);
    try {
      const saved = await catalogStore.saveInstrument(candidateToCreateBody(candidate), {
        syncToServer,
      });
      handleSelect(saved.instrument);
    } finally {
      setAddingSymbol(null);
    }
  }

  function handleOpenSpecEditor(draft: CreateInstrumentBody) {
    setOpen(false);
    resetDialogState();
    onEditSpec?.(draft);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          resetDialogState();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          data-testid="instrument-picker-trigger"
          className="h-11 w-full justify-between border-border bg-card px-3 text-left hover:bg-card/80"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="font-mono text-sm font-bold tracking-wide text-foreground">
              {selected.symbol}
            </span>
            {selected.symbolAlias && (
              <span
                data-testid="selected-symbol-alias"
                className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary"
              >
                {selected.symbolAlias}
              </span>
            )}
            <span className="truncate text-xs text-muted-foreground">{selected.name}</span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {selected.verified ? (
              <Badge
                variant="outline"
                data-testid="verified-spec-badge"
                className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-300"
              >
                <CheckCircle2Icon className="size-2.5" />
                verified
              </Badge>
            ) : (
              <Badge
                variant="outline"
                data-testid="verify-spec-badge"
                className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-300"
              >
                <AlertTriangleIcon className="size-2.5" />
                verify spec
              </Badge>
            )}
            <ChevronDownIcon className="size-4 text-muted-foreground" />
          </div>
        </Button>
      </DialogTrigger>

      <DialogContent
        className="top-[8%] max-h-[84dvh] translate-y-0 gap-3 p-3 sm:max-w-md"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          searchInputRef.current?.focus();
        }}
      >
        <DialogHeader className="gap-1">
          <DialogTitle className="text-sm">Select Instrument</DialogTitle>
          <DialogDescription className="text-xs">
            Instant local search over cached catalog, or search online to auto-add any symbol.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            data-testid="instrument-search-input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (lookupError) setLookupError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) {
                e.preventDefault();
                handleSelect(results[0]);
              }
            }}
            placeholder="Search symbol or name (e.g. AAPL, SOLUSD, USDPKR)..."
            className="h-10 pl-8 font-mono text-sm"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {ASSET_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setAssetFilter(filter.value)}
              className={cn(
                "shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                assetFilter === filter.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <div
          data-testid="instrument-search-results"
          className="max-h-[48dvh] space-y-1.5 overflow-y-auto pr-0.5"
        >
          {results.length > 0 &&
            results.map((item) => {
              const isSelected = item.symbol === selected.symbol;
              return (
                <button
                  key={item.symbol}
                  type="button"
                  data-testid={`instrument-option-${item.symbol}`}
                  onClick={() => handleSelect(item)}
                  className={cn(
                    "flex min-h-11 w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors",
                    isSelected
                      ? "border-primary/60 bg-primary/10"
                      : "border-transparent bg-muted/30 hover:border-border hover:bg-muted/60"
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold">{item.symbol}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                        {item.assetClass}
                      </span>
                      {item.verified ? (
                        <span className="text-[10px] text-emerald-400">verified</span>
                      ) : (
                        <span className="text-[10px] text-amber-400">unverified</span>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {item.name} · CS {item.contractSize.toLocaleString()} · Pip {item.pipSize}
                    </p>
                  </div>
                  {isSelected && <CheckIcon className="size-4 shrink-0 text-primary" />}
                </button>
              );
            })}

          {/* Online Lookup CTA when query has no exact local catalog match */}
          {trimmedQuery.length >= 2 && !hasExactLocalMatch && (
            <div className="space-y-2 rounded-lg border border-dashed border-border bg-card/60 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 text-xs text-muted-foreground">
                  {results.length === 0
                    ? `No local match for "${trimmedQuery}".`
                    : `Not seeing "${normalizedUpperQuery}" locally?`}
                </div>
                <Button
                  type="button"
                  size="sm"
                  data-testid="search-online-button"
                  disabled={isLookingUp}
                  onClick={() => void handleSearchOnline()}
                  className="h-8 shrink-0 gap-1.5 text-xs"
                >
                  {isLookingUp ? (
                    <Loader2Icon className="size-3.5 animate-spin" />
                  ) : (
                    <GlobeIcon className="size-3.5" />
                  )}
                  {isLookingUp ? "Searching..." : "Search online"}
                </Button>
              </div>

              {lookupError && (
                <div
                  role="alert"
                  data-testid="lookup-error"
                  className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-200"
                >
                  <div>{lookupError}</div>
                  {onEditSpec && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="add-manual-instrument-button"
                      onClick={() => handleOpenSpecEditor(buildManualFallbackDraft(trimmedQuery))}
                      className="h-7 gap-1 text-[11px]"
                    >
                      <PlusIcon className="size-3" />
                      Add {normalizedUpperQuery} manually
                    </Button>
                  )}
                </div>
              )}

              {lookupResults && (
                <div data-testid="online-lookup-results" className="space-y-1.5">
                  {lookupResults.warnings && lookupResults.warnings.length > 0 && (
                    <div className="rounded bg-amber-500/10 px-2 py-1 text-[10px] text-amber-300">
                      Partial provider notice: {lookupResults.warnings[0]}
                    </div>
                  )}

                  {lookupResults.candidates.length === 0 ? (
                    <div className="space-y-2 py-1 text-xs text-muted-foreground">
                      <div>No online matches found for &ldquo;{lookupResults.query}&rdquo;.</div>
                      {onEditSpec && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid="add-manual-instrument-button"
                          onClick={() =>
                            handleOpenSpecEditor(buildManualFallbackDraft(lookupResults.query))
                          }
                          className="h-7 gap-1 text-[11px]"
                        >
                          <PlusIcon className="size-3" />
                          Add {normalizedUpperQuery} manually
                        </Button>
                      )}
                    </div>
                  ) : (
                    lookupResults.candidates.map((cand) => (
                      <div
                        key={`${cand.symbol}:${cand.yahooSymbol ?? cand.binanceSymbol ?? cand.source}`}
                        data-testid={`lookup-candidate-${cand.symbol}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-bold">{cand.symbol}</span>
                            <span className="rounded bg-muted px-1 py-0.5 text-[10px] uppercase text-muted-foreground">
                              {cand.assetClass}
                            </span>
                            {cand.exchange && (
                              <span className="truncate text-[10px] text-muted-foreground">
                                {cand.exchange}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {cand.name} · CS {cand.proposedSpec.contractSize} · Pip{" "}
                            {cand.proposedSpec.pipSize} ({cand.quoteCcy})
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {onEditSpec && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              data-testid={`edit-candidate-${cand.symbol}`}
                              onClick={() => handleOpenSpecEditor(candidateToCreateBody(cand))}
                              className="h-7 px-2 text-[11px]"
                              title="Edit specs before adding"
                            >
                              <SlidersHorizontalIcon className="size-3" />
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            data-testid={`add-candidate-${cand.symbol}`}
                            disabled={addingSymbol === cand.symbol}
                            onClick={() => void handleAddCandidate(cand)}
                            className="h-7 px-2.5 text-xs"
                          >
                            {addingSymbol === cand.symbol ? "Adding..." : "Add"}
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
