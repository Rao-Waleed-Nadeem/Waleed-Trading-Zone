"use client";

import { useMemo, useRef, useState } from "react";
import { CheckIcon, ChevronDownIcon, SearchIcon, AlertTriangleIcon } from "lucide-react";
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
import { catalogStore, type CatalogInstrument } from "@/modules/instruments";
import type { AssetClass } from "@/modules/risk-calculator/engine";

const ASSET_FILTERS: ReadonlyArray<{ label: string; value: AssetClass | "all" }> = [
  { label: "All", value: "all" },
  { label: "Forex", value: "forex" },
  { label: "Metals", value: "metal" },
  { label: "Indices", value: "index" },
  { label: "Energy", value: "energy" },
  { label: "Crypto", value: "crypto" },
];

export interface InstrumentPickerProps {
  selected: CatalogInstrument;
  onSelect: (instrument: CatalogInstrument) => void;
}

export function InstrumentPicker({ selected, onSelect }: InstrumentPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [assetFilter, setAssetFilter] = useState<AssetClass | "all">("all");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    return catalogStore.search(query, {
      assetClass: assetFilter === "all" ? undefined : assetFilter,
      limit: 30,
    });
  }, [query, assetFilter]);

  function handleSelect(instrument: CatalogInstrument) {
    onSelect(instrument);
    setOpen(false);
    setQuery("");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setQuery("");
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
            <span className="truncate text-xs text-muted-foreground">{selected.name}</span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!selected.verified && (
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
        className="top-[10%] max-h-[82dvh] translate-y-0 gap-3 p-3 sm:max-w-md"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          searchInputRef.current?.focus();
        }}
      >
        <DialogHeader className="gap-1">
          <DialogTitle className="text-sm">Select Instrument</DialogTitle>
          <DialogDescription className="text-xs">
            Instant local search over cached catalog (works offline).
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            data-testid="instrument-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) {
                e.preventDefault();
                handleSelect(results[0]);
              }
            }}
            placeholder="Search symbol or name (e.g. EURUSD, XAU, BTC)..."
            className="h-10 pl-8 font-mono text-sm"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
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
          className="max-h-[48dvh] space-y-1 overflow-y-auto pr-0.5"
        >
          {results.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No local match for &ldquo;{query.trim()}&rdquo;. Online lookup &amp; auto-add is
              scheduled in T10.
            </div>
          ) : (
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
                      {!item.verified && (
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
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
