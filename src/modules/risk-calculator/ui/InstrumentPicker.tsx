"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { AlertTriangleIcon, CheckCircle2Icon, ChevronDownIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { CreateInstrumentBody } from "@/modules/instruments/schemas";
import type { CatalogInstrument } from "@/modules/instruments/types";

const preloadPickerDialog = () => import("./InstrumentPickerDialog");

const InstrumentPickerDialog = dynamic(
  () => preloadPickerDialog().then((mod) => mod.InstrumentPickerDialog),
  { ssr: false }
);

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

  // Preload dialog chunk after first paint so offline clicks work without waiting on network.
  useEffect(() => {
    const timer = setTimeout(() => {
      void preloadPickerDialog();
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        data-testid="instrument-picker-trigger"
        onPointerEnter={() => void preloadPickerDialog()}
        onFocus={() => void preloadPickerDialog()}
        onClick={() => setOpen(true)}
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

      {open && (
        <InstrumentPickerDialog
          open={open}
          selectedSymbol={selected.symbol}
          syncToServer={syncToServer}
          onOpenChange={setOpen}
          onSelect={onSelect}
          onEditSpec={onEditSpec}
        />
      )}
    </>
  );
}
