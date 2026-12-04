export const STALE_FX_THRESHOLD_MS = 10 * 60 * 1_000;

export function computeRateAgeMs(asOf: string | null, nowMs = Date.now()): number | undefined {
  if (!asOf) {
    return undefined;
  }
  const parsed = Date.parse(asOf);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  return Math.max(0, nowMs - parsed);
}

export function isRateStale(
  asOf: string | null,
  thresholdMs = STALE_FX_THRESHOLD_MS,
  nowMs = Date.now()
): boolean {
  const ageMs = computeRateAgeMs(asOf, nowMs);
  return ageMs !== undefined && ageMs > thresholdMs;
}

export function formatRateAge(asOf: string | null, nowMs = Date.now()): string {
  const ageMs = computeRateAgeMs(asOf, nowMs);
  if (ageMs === undefined) {
    return "no rate";
  }

  const seconds = Math.floor(ageMs / 1_000);
  if (seconds < 5) {
    return "just now";
  }
  if (seconds < 60) {
    return `${seconds} s ago`;
  }

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes} m ago`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} h ago`;
  }

  const days = Math.floor(hours / 24);
  return `${days} d ago`;
}

export function formatConversionRate(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) {
    return "—";
  }
  if (rate >= 100) {
    return rate.toFixed(2);
  }
  if (rate >= 10) {
    return rate.toFixed(3);
  }
  if (rate >= 0.5) {
    return rate.toFixed(4);
  }
  return rate.toPrecision(4);
}
