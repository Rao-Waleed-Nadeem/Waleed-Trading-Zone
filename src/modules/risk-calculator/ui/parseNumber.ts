export function countStepDecimals(step: number): number {
  if (!Number.isFinite(step) || step <= 0) {
    return 2;
  }
  const str = step.toString();
  const expIdx = str.indexOf("e-");
  if (expIdx !== -1) {
    const exp = Number(str.slice(expIdx + 2));
    return Number.isFinite(exp) ? exp : 2;
  }
  const dotIdx = str.indexOf(".");
  return dotIdx === -1 ? 0 : str.length - dotIdx - 1;
}

/**
 * Parses numeric input cleanly with support for pasted numbers, whitespace,
 * and European/mobile comma decimals (e.g. "1,1000" -> 1.1, "1,250.50" -> 1250.5).
 */
export function parseDecimalInput(raw: string): number | null {
  const cleaned = raw.replace(/\s+/g, "").replace(/^\+/, "");
  if (!cleaned || cleaned === "." || cleaned === "," || cleaned === "-") {
    return null;
  }

  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    // Both separators present: whichever appears last is the decimal separator.
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (lastComma !== -1) {
    const firstComma = cleaned.indexOf(",");
    if (firstComma === lastComma) {
      normalized = cleaned.replace(",", ".");
    } else {
      // Multiple commas -> treat as thousands separators
      normalized = cleaned.replace(/,/g, "");
    }
  }

  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatLotSize(lots: number, volumeStep: number): string {
  if (!Number.isFinite(lots)) {
    return "0.00";
  }
  const decimals = Math.min(8, Math.max(0, countStepDecimals(volumeStep)));
  return lots.toFixed(decimals);
}

export function formatMoney(amount: number, currency: string): string {
  if (!Number.isFinite(amount)) {
    return `0.00 ${currency}`;
  }
  const formatted = amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${formatted} ${currency}`;
}
