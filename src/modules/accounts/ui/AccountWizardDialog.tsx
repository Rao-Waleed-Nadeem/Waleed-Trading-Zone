"use client";

import { useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, WalletIcon } from "lucide-react";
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
import type { RiskMode } from "@/modules/risk-calculator/engine";
import { parseDecimalInput } from "@/modules/risk-calculator/ui/parseNumber";
import { accountsStore } from "../client";
import type { TradingAccount } from "../types";

const CURRENCY_CHIPS = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "PKR"] as const;
const LEVERAGE_CHIPS = ["30", "50", "100", "200", "500"] as const;
const RISK_PERCENT_CHIPS = ["0.25", "0.5", "1", "2"] as const;

export interface AccountWizardDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (account: TradingAccount) => void;
}

export function AccountWizardDialog({ open, onOpenChange, onCreated }: AccountWizardDialogProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [balanceStr, setBalanceStr] = useState("1000");
  const [leverageStr, setLeverageStr] = useState("100");
  const [riskMode, setRiskMode] = useState<RiskMode>("percent");
  const [riskValueStr, setRiskValueStr] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function resetWizard() {
    setStep(1);
    setName("");
    setCurrency("USD");
    setBalanceStr("1000");
    setLeverageStr("100");
    setRiskMode("percent");
    setRiskValueStr("1");
    setError(null);
    setSubmitting(false);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      resetWizard();
    }
    onOpenChange(nextOpen);
  }

  function validateStep1(): boolean {
    if (name.trim().length === 0) {
      setError("Enter an account name (e.g. VebsonFX Live or Prop Demo).");
      return false;
    }
    if (!/^[A-Za-z]{3}$/.test(currency.trim())) {
      setError("Account currency must be a 3-letter ISO code (e.g. USD, EUR, GBP).");
      return false;
    }
    setError(null);
    return true;
  }

  function validateStep2(): boolean {
    const parsedBalance = parseDecimalInput(balanceStr);
    if (parsedBalance === null || parsedBalance <= 0) {
      setError("Starting balance must be greater than 0.");
      return false;
    }
    const parsedLeverage = parseDecimalInput(leverageStr);
    if (parsedLeverage === null || parsedLeverage < 1 || parsedLeverage > 5000) {
      setError("Leverage must be between 1:1 and 1:5000.");
      return false;
    }
    setError(null);
    return true;
  }

  function validateStep3(): boolean {
    const parsedRisk = parseDecimalInput(riskValueStr);
    if (parsedRisk === null || parsedRisk <= 0) {
      setError("Default risk must be greater than 0.");
      return false;
    }
    if (riskMode === "percent" && parsedRisk > 100) {
      setError("Default percentage risk cannot exceed 100%.");
      return false;
    }
    setError(null);
    return true;
  }

  function handleNext() {
    if (step === 1 && validateStep1()) {
      setStep(2);
    } else if (step === 2 && validateStep2()) {
      setStep(3);
    }
  }

  async function handleSubmit() {
    if (!validateStep1() || !validateStep2() || !validateStep3()) {
      return;
    }

    const parsedBalance = parseDecimalInput(balanceStr)!;
    const parsedLeverage = Math.round(parseDecimalInput(leverageStr)!);
    const parsedRisk = parseDecimalInput(riskValueStr)!;

    setSubmitting(true);
    try {
      const { account } = await accountsStore.createAccount({
        name: name.trim(),
        currency: currency.trim().toUpperCase(),
        balance: parsedBalance,
        leverage: parsedLeverage,
        defaultRiskMode: riskMode,
        defaultRiskValue: parsedRisk,
        isDefault: true,
      });
      onCreated?.(account);
      handleOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent data-testid="account-wizard-dialog" className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <WalletIcon className="size-4 text-primary" />
            New Trading Account
          </DialogTitle>
          <DialogDescription className="text-xs">
            Step {step} of 3 · Saved locally & synced automatically when signed in
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-1.5" aria-hidden="true">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={cn(
                "h-1 flex-1 rounded-full transition-colors",
                step >= idx ? "bg-primary" : "bg-muted"
              )}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="wizard-account-name" className="text-xs">
                Account Name *
              </Label>
              <Input
                id="wizard-account-name"
                data-testid="wizard-name-input"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="VebsonFX Live"
                className="h-10"
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wizard-currency-input" className="text-xs">
                Account Currency *
              </Label>
              <div className="grid grid-cols-4 gap-1.5">
                {CURRENCY_CHIPS.map((ccy) => (
                  <button
                    key={ccy}
                    type="button"
                    data-testid={`wizard-currency-${ccy}`}
                    onClick={() => {
                      setCurrency(ccy);
                      if (error) setError(null);
                    }}
                    className={cn(
                      "h-8 rounded-md border font-mono text-xs font-medium transition-colors",
                      currency.trim().toUpperCase() === ccy
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {ccy}
                  </button>
                ))}
              </div>
              <Input
                id="wizard-currency-input"
                data-testid="wizard-currency-input"
                maxLength={3}
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                placeholder="USD"
                className="h-9 font-mono text-xs uppercase"
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="wizard-balance-input" className="text-xs">
                Starting Balance ({currency.trim().toUpperCase()}) *
              </Label>
              <Input
                id="wizard-balance-input"
                data-testid="wizard-balance-input"
                inputMode="decimal"
                value={balanceStr}
                onChange={(e) => {
                  setBalanceStr(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="1000"
                className="h-10 font-mono text-base tabular-nums"
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wizard-leverage-input" className="text-xs">
                Leverage (1 : N) *
              </Label>
              <div className="grid grid-cols-5 gap-1.5">
                {LEVERAGE_CHIPS.map((lev) => (
                  <button
                    key={lev}
                    type="button"
                    onClick={() => {
                      setLeverageStr(lev);
                      if (error) setError(null);
                    }}
                    className={cn(
                      "h-8 rounded-md border font-mono text-[11px] font-medium transition-colors",
                      leverageStr.trim() === lev
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    )}
                  >
                    1:{lev}
                  </button>
                ))}
              </div>
              <Input
                id="wizard-leverage-input"
                data-testid="wizard-leverage-input"
                inputMode="decimal"
                value={leverageStr}
                onChange={(e) => setLeverageStr(e.target.value)}
                placeholder="100"
                className="h-9 font-mono text-sm tabular-nums"
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="wizard-risk-input" className="text-xs">
                Default Risk per Trade *
              </Label>
              <div className="flex items-center gap-2">
                <div className="inline-flex h-9 shrink-0 rounded-md border border-input bg-muted/40 p-0.5">
                  <button
                    type="button"
                    data-testid="wizard-risk-mode-percent"
                    onClick={() => setRiskMode("percent")}
                    className={cn(
                      "rounded px-2.5 text-xs font-semibold",
                      riskMode === "percent"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    )}
                  >
                    %
                  </button>
                  <button
                    type="button"
                    data-testid="wizard-risk-mode-amount"
                    onClick={() => setRiskMode("amount")}
                    className={cn(
                      "rounded px-2.5 text-xs font-semibold",
                      riskMode === "amount"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    )}
                  >
                    $
                  </button>
                </div>
                <Input
                  id="wizard-risk-input"
                  data-testid="wizard-risk-input"
                  inputMode="decimal"
                  value={riskValueStr}
                  onChange={(e) => {
                    setRiskValueStr(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={riskMode === "percent" ? "1" : "10"}
                  className="h-9 font-mono text-sm tabular-nums"
                />
              </div>

              {riskMode === "percent" && (
                <div className="grid grid-cols-4 gap-1.5">
                  {RISK_PERCENT_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setRiskValueStr(chip)}
                      className={cn(
                        "h-8 rounded-md border font-mono text-xs font-medium",
                        riskValueStr.trim() === chip
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {chip}%
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border bg-card/70 px-3 py-2 text-xs">
              <div className="font-medium text-foreground">{name.trim() || "New Account"}</div>
              <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                {balanceStr} {currency.trim().toUpperCase()} · 1:{leverageStr} · Risk{" "}
                {riskMode === "percent" ? `${riskValueStr}%` : `${riskValueStr} ${currency}`}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            data-testid="wizard-error"
            className="rounded-md border border-destructive/60 bg-destructive/15 px-2.5 py-1.5 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          {step > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
            >
              <ArrowLeftIcon className="mr-1 size-3.5" />
              Back
            </Button>
          ) : (
            <Button type="button" variant="ghost" size="sm" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
          )}

          {step < 3 ? (
            <Button type="button" size="sm" data-testid="wizard-next-button" onClick={handleNext}>
              Next
              <ArrowRightIcon className="ml-1 size-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              data-testid="wizard-submit-button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
            >
              <CheckIcon className="mr-1 size-3.5" />
              {submitting ? "Creating..." : "Create Account"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
