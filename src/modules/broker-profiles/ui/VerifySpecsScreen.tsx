"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  SearchIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { fetchClientAuthStatus } from "@/modules/accounts/client";
import {
  brokerProfilesStore,
  makeOverrideKey,
  resolveEffectiveInstrument,
  selectActiveBrokerProfile,
} from "@/modules/broker-profiles/client";
import type { EffectiveCatalogInstrument } from "@/modules/broker-profiles/types";
import { catalogStore } from "@/modules/instruments/client/catalogStore";
import { parseDecimalInput } from "@/modules/risk-calculator/ui/parseNumber";

type SpecFilterMode = "all" | "unverified" | "verified" | "overridden";

interface InlineEditDraft {
  symbol: string;
  instrumentId?: string;
  contractSize: string;
  pipSize: string;
  digits: string;
  volumeMin: string;
  volumeStep: string;
  volumeMax: string;
  leverageCap: string;
  symbolAlias: string;
  error: string | null;
}

const SERVER_CATALOG_SNAPSHOT = catalogStore.getSnapshot();
const SERVER_PROFILES_SNAPSHOT = brokerProfilesStore.getSnapshot();

function buildDraftFromEffective(item: EffectiveCatalogInstrument): InlineEditDraft {
  return {
    symbol: item.symbol,
    ...(item.id ? { instrumentId: item.id } : {}),
    contractSize: String(item.contractSize),
    pipSize: String(item.pipSize),
    digits: String(item.digits),
    volumeMin: String(item.volumeMin),
    volumeStep: String(item.volumeStep),
    volumeMax: String(item.volumeMax),
    leverageCap: item.leverageCap !== undefined ? String(item.leverageCap) : "",
    symbolAlias: item.symbolAlias ?? "",
    error: null,
  };
}

export function VerifySpecsScreen() {
  const catalog = useSyncExternalStore(
    (listener) => catalogStore.subscribe(listener),
    () => catalogStore.getSnapshot(),
    () => SERVER_CATALOG_SNAPSHOT
  );

  const profilesState = useSyncExternalStore(
    (listener) => brokerProfilesStore.subscribe(listener),
    () => brokerProfilesStore.getSnapshot(),
    () => SERVER_PROFILES_SNAPSHOT
  );

  const activeProfile = selectActiveBrokerProfile(profilesState);

  const [cloudSynced, setCloudSynced] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<SpecFilterMode>("all");
  const [expandedSymbol, setExpandedSymbol] = useState<string | null>(null);
  const [draft, setDraft] = useState<InlineEditDraft | null>(null);

  const [newProfileOpen, setNewProfileOpen] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");
  const [newProfileNotes, setNewProfileNotes] = useState("");
  const [newProfileError, setNewProfileError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function init() {
      await Promise.all([catalogStore.initSync(), brokerProfilesStore.hydrateFromLocalDb()]);
      const authStatus = await fetchClientAuthStatus();
      if (!active) return;

      if (authStatus.authenticated) {
        setCloudSynced(true);
        await brokerProfilesStore.syncWithServer();
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, []);

  const effectiveInstruments = useMemo<EffectiveCatalogInstrument[]>(() => {
    return catalog.instruments.map((inst) => {
      const override = profilesState.overrideMap.get(
        makeOverrideKey(activeProfile.id, inst.symbol)
      );
      return resolveEffectiveInstrument(inst, override, activeProfile.id, activeProfile.isDefault);
    });
  }, [activeProfile.id, activeProfile.isDefault, catalog.instruments, profilesState.overrideMap]);

  const counts = useMemo(() => {
    let verified = 0;
    let overridden = 0;
    for (const item of effectiveInstruments) {
      if (item.verified) verified += 1;
      if (item.hasOverride) overridden += 1;
    }
    return {
      total: effectiveInstruments.length,
      verified,
      unverified: effectiveInstruments.length - verified,
      overridden,
    };
  }, [effectiveInstruments]);

  const filteredInstruments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return effectiveInstruments.filter((item) => {
      if (filterMode === "unverified" && item.verified) return false;
      if (filterMode === "verified" && !item.verified) return false;
      if (filterMode === "overridden" && !item.hasOverride) return false;

      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        (item.symbolAlias?.toLowerCase().includes(q) ?? false) ||
        item.assetClass.toLowerCase().includes(q)
      );
    });
  }, [effectiveInstruments, filterMode, searchQuery]);

  async function handleCreateProfile(event: React.FormEvent) {
    event.preventDefault();
    const cleanName = newProfileName.trim();
    if (!cleanName) {
      setNewProfileError("Enter a broker profile name (e.g. Cent Account).");
      return;
    }
    try {
      await brokerProfilesStore.createProfile(
        {
          name: cleanName,
          notes: newProfileNotes.trim() || null,
          activate: true,
        },
        { syncToServer: cloudSynced }
      );
      setNewProfileName("");
      setNewProfileNotes("");
      setNewProfileError(null);
      setNewProfileOpen(false);
      setExpandedSymbol(null);
      setDraft(null);
    } catch (err) {
      setNewProfileError(err instanceof Error ? err.message : "Failed to create profile.");
    }
  }

  function openRowEditor(item: EffectiveCatalogInstrument) {
    if (expandedSymbol === item.symbol) {
      setExpandedSymbol(null);
      setDraft(null);
      return;
    }
    setExpandedSymbol(item.symbol);
    setDraft(buildDraftFromEffective(item));
  }

  async function handleToggleVerified(item: EffectiveCatalogInstrument) {
    await brokerProfilesStore.upsertOverride(
      activeProfile.id,
      { ...(item.id ? { id: item.id } : {}), symbol: item.symbol },
      { verified: !item.verified },
      { syncToServer: cloudSynced }
    );
  }

  async function handleSaveInlineDraft(markVerified?: boolean) {
    if (!draft) return;

    const contractSize = parseDecimalInput(draft.contractSize);
    const pipSize = parseDecimalInput(draft.pipSize);
    const digits = parseDecimalInput(draft.digits);
    const volumeMin = parseDecimalInput(draft.volumeMin);
    const volumeStep = parseDecimalInput(draft.volumeStep);
    const volumeMax = parseDecimalInput(draft.volumeMax);
    const leverageCap = draft.leverageCap.trim() ? parseDecimalInput(draft.leverageCap) : null;

    if (
      contractSize === null ||
      contractSize <= 0 ||
      pipSize === null ||
      pipSize <= 0 ||
      digits === null ||
      !Number.isInteger(digits) ||
      digits < 0 ||
      digits > 8 ||
      volumeMin === null ||
      volumeMin <= 0 ||
      volumeStep === null ||
      volumeStep <= 0 ||
      volumeMax === null ||
      volumeMax < volumeMin
    ) {
      setDraft({
        ...draft,
        error: "Enter positive contract, pip, and lot step/min/max values (Max >= Min).",
      });
      return;
    }

    if (leverageCap !== null && (!Number.isInteger(leverageCap) || leverageCap < 1)) {
      setDraft({
        ...draft,
        error: "Leverage cap must be a positive integer.",
      });
      return;
    }

    await brokerProfilesStore.upsertOverride(
      activeProfile.id,
      {
        ...(draft.instrumentId ? { id: draft.instrumentId } : {}),
        symbol: draft.symbol,
      },
      {
        contractSize,
        pipSize,
        digits,
        volumeMin,
        volumeStep,
        volumeMax,
        leverageCap,
        symbolAlias: draft.symbolAlias.trim() || null,
        ...(markVerified !== undefined ? { verified: markVerified } : {}),
      },
      { syncToServer: cloudSynced }
    );

    setExpandedSymbol(null);
    setDraft(null);
  }

  async function handleResetOverride(item: EffectiveCatalogInstrument) {
    await brokerProfilesStore.clearOverride(
      activeProfile.id,
      { ...(item.id ? { id: item.id } : {}), symbol: item.symbol },
      { syncToServer: cloudSynced }
    );
    setExpandedSymbol(null);
    setDraft(null);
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
            <h1 className="text-sm font-semibold tracking-tight text-foreground">
              Verify Broker Specs
            </h1>
            <p className="text-[11px] text-muted-foreground">
              Per-profile contract size, pip size & lot step
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="new-broker-profile-button"
          onClick={() => setNewProfileOpen((open) => !open)}
          className="h-8 gap-1 px-2.5 text-xs"
        >
          <PlusIcon className="size-3.5" />
          Profile
        </Button>
      </header>

      {/* Active Broker Profile Switcher & Stats */}
      <section className="space-y-2 rounded-lg border border-border bg-card/60 p-3">
        <div className="flex items-center justify-between gap-2">
          <Label
            htmlFor="broker-profile-select"
            className="text-xs font-medium text-muted-foreground"
          >
            Broker Profile
          </Label>
          <div className="flex items-center gap-2 text-[11px]">
            <span data-testid="verified-count-summary" className="font-mono text-emerald-300">
              {counts.verified}/{counts.total} verified
            </span>
            {activeProfile.name === "VebsonFX" && (
              <a
                href="https://webtrading.vebsonfx.com/terminal"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-primary hover:underline"
              >
                Terminal
                <ExternalLinkIcon className="size-2.5" />
              </a>
            )}
          </div>
        </div>

        <select
          id="broker-profile-select"
          data-testid="broker-profile-select"
          value={activeProfile.id}
          onChange={(e) => {
            void brokerProfilesStore.setActiveProfile(e.target.value);
            setExpandedSymbol(null);
            setDraft(null);
          }}
          className="h-10 w-full rounded-md border border-border bg-background px-2.5 text-sm font-medium text-foreground outline-none focus-visible:border-ring"
        >
          {profilesState.profiles.map((profile) => (
            <option
              key={profile.id}
              value={profile.id}
              className="bg-popover text-popover-foreground"
            >
              {profile.name}
              {profile.isDefault ? " (Default)" : ""}
              {profile.notes ? ` · ${profile.notes}` : ""}
            </option>
          ))}
        </select>

        {newProfileOpen && (
          <form
            data-testid="new-broker-profile-form"
            onSubmit={handleCreateProfile}
            className="space-y-2 rounded-md border border-border bg-background/80 p-2.5"
          >
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="new-profile-name" className="text-[11px] text-muted-foreground">
                  Profile Name *
                </Label>
                <Input
                  id="new-profile-name"
                  data-testid="create-profile-name-input"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder="e.g. Cent Account"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="new-profile-notes" className="text-[11px] text-muted-foreground">
                  Notes
                </Label>
                <Input
                  id="new-profile-notes"
                  data-testid="create-profile-notes-input"
                  value={newProfileNotes}
                  onChange={(e) => setNewProfileNotes(e.target.value)}
                  placeholder="Optional broker notes"
                  className="h-9 text-xs"
                />
              </div>
            </div>
            {newProfileError && <p className="text-[11px] text-destructive">{newProfileError}</p>}
            <div className="flex justify-end gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setNewProfileOpen(false)}
                className="h-7 px-2 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                data-testid="create-profile-submit"
                className="h-7 px-3 text-xs"
              >
                Create Profile
              </Button>
            </div>
          </form>
        )}
      </section>

      {/* Search & Filter Tabs */}
      <section className="space-y-2">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-testid="specs-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter symbols (XAUUSD, EURUSD, alias...)"
            className="h-10 pl-8 font-mono text-sm"
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        <div className="grid grid-cols-4 gap-1 text-[11px]">
          {(
            [
              { id: "all", label: `All (${counts.total})` },
              { id: "unverified", label: `Verify (${counts.unverified})` },
              { id: "verified", label: `Verified (${counts.verified})` },
              { id: "overridden", label: `Custom (${counts.overridden})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`specs-filter-${tab.id}`}
              onClick={() => setFilterMode(tab.id)}
              className={cn(
                "rounded-md border px-1.5 py-1.5 font-medium transition-colors",
                filterMode === tab.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {/* Instrument List with Edit-In-Place */}
      <section className="space-y-2 pb-4" data-testid="specs-instrument-list">
        {filteredInstruments.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            No instruments match this filter.
          </div>
        ) : (
          filteredInstruments.map((item) => {
            const isExpanded = expandedSymbol === item.symbol;
            return (
              <div
                key={item.symbol}
                data-testid={`spec-row-${item.symbol}`}
                className={cn(
                  "rounded-lg border p-2.5 transition-colors",
                  isExpanded
                    ? "border-primary/60 bg-card"
                    : "border-border bg-card/50 hover:bg-card/80"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-bold text-foreground">
                        {item.symbol}
                      </span>
                      {item.symbolAlias && (
                        <span
                          data-testid={`spec-row-alias-${item.symbol}`}
                          className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary"
                        >
                          {item.symbolAlias}
                        </span>
                      )}
                      <span className="rounded bg-muted px-1 py-0.5 text-[10px] uppercase text-muted-foreground">
                        {item.assetClass}
                      </span>
                      {item.hasOverride && (
                        <span className="rounded bg-blue-500/15 px-1 py-0.5 text-[10px] font-medium text-blue-300">
                          override
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">{item.name}</p>
                    <p className="mt-1 font-mono text-[11px] text-foreground/90 tabular-nums">
                      CS {item.contractSize.toLocaleString()} · Pip {item.pipSize} · Step{" "}
                      {item.volumeStep} · Min {item.volumeMin}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    {item.verified ? (
                      <Badge
                        variant="outline"
                        data-testid={`spec-row-verified-${item.symbol}`}
                        className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-300"
                      >
                        <CheckCircle2Icon className="size-2.5" />
                        verified
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        data-testid={`spec-row-unverified-${item.symbol}`}
                        className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-300"
                      >
                        <AlertTriangleIcon className="size-2.5" />
                        verify spec
                      </Badge>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid={`spec-row-verify-toggle-${item.symbol}`}
                        onClick={() => void handleToggleVerified(item)}
                        title={item.verified ? "Mark unverified" : "Mark verified for this profile"}
                        className={cn(
                          "inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors",
                          item.verified
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                            : "border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                        )}
                      >
                        <ShieldCheckIcon className="size-3" />
                        {item.verified ? "Verified" : "Verify"}
                      </button>
                      <button
                        type="button"
                        data-testid={`spec-row-edit-${item.symbol}`}
                        onClick={() => openRowEditor(item)}
                        className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                      >
                        <PencilIcon className="size-3" />
                        {isExpanded ? "Close" : "Edit"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Inline Edit-In-Place Panel */}
                {isExpanded && draft && (
                  <div
                    data-testid={`spec-row-editor-${item.symbol}`}
                    className="mt-2.5 space-y-2 border-t border-border pt-2.5"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">Contract Size</Label>
                        <Input
                          data-testid={`spec-edit-contractSize-${item.symbol}`}
                          inputMode="decimal"
                          value={draft.contractSize}
                          onChange={(e) => setDraft({ ...draft, contractSize: e.target.value })}
                          className="h-8 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">Pip Size</Label>
                        <Input
                          data-testid={`spec-edit-pipSize-${item.symbol}`}
                          inputMode="decimal"
                          value={draft.pipSize}
                          onChange={(e) => setDraft({ ...draft, pipSize: e.target.value })}
                          className="h-8 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">Lot Step</Label>
                        <Input
                          data-testid={`spec-edit-volumeStep-${item.symbol}`}
                          inputMode="decimal"
                          value={draft.volumeStep}
                          onChange={(e) => setDraft({ ...draft, volumeStep: e.target.value })}
                          className="h-8 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">Min Lot</Label>
                        <Input
                          data-testid={`spec-edit-volumeMin-${item.symbol}`}
                          inputMode="decimal"
                          value={draft.volumeMin}
                          onChange={(e) => setDraft({ ...draft, volumeMin: e.target.value })}
                          className="h-8 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">Max Lot</Label>
                        <Input
                          data-testid={`spec-edit-volumeMax-${item.symbol}`}
                          inputMode="decimal"
                          value={draft.volumeMax}
                          onChange={(e) => setDraft({ ...draft, volumeMax: e.target.value })}
                          className="h-8 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">Digits</Label>
                        <Input
                          data-testid={`spec-edit-digits-${item.symbol}`}
                          inputMode="numeric"
                          value={draft.digits}
                          onChange={(e) => setDraft({ ...draft, digits: e.target.value })}
                          className="h-8 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">
                          Leverage Cap (opt)
                        </Label>
                        <Input
                          data-testid={`spec-edit-leverageCap-${item.symbol}`}
                          inputMode="numeric"
                          value={draft.leverageCap}
                          onChange={(e) => setDraft({ ...draft, leverageCap: e.target.value })}
                          placeholder="None"
                          className="h-8 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">
                          Broker Alias (opt)
                        </Label>
                        <Input
                          data-testid={`spec-edit-symbolAlias-${item.symbol}`}
                          value={draft.symbolAlias}
                          onChange={(e) => setDraft({ ...draft, symbolAlias: e.target.value })}
                          placeholder="e.g. GOLD.m"
                          className="h-8 font-mono text-xs"
                        />
                      </div>
                    </div>

                    {draft.error && (
                      <p className="rounded border border-destructive/40 bg-destructive/10 px-2 py-1 text-[11px] text-destructive">
                        {draft.error}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {item.hasOverride ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          data-testid={`spec-edit-reset-${item.symbol}`}
                          onClick={() => void handleResetOverride(item)}
                          className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                        >
                          <RotateCcwIcon className="size-3" />
                          Reset
                        </Button>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Base catalog spec</span>
                      )}

                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid={`spec-edit-save-${item.symbol}`}
                          onClick={() => void handleSaveInlineDraft(undefined)}
                          className="h-8 px-2.5 text-xs"
                        >
                          Save
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          data-testid={`spec-edit-save-verify-${item.symbol}`}
                          onClick={() => void handleSaveInlineDraft(true)}
                          className="h-8 gap-1 px-3 text-xs"
                        >
                          <CheckCircle2Icon className="size-3" />
                          Save &amp; Verify
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>
    </main>
  );
}
