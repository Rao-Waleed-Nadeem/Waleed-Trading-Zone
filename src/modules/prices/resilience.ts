export type CircuitState = "closed" | "open" | "half-open";

export interface CircuitBreakerOptions {
  name: string;
  failureThreshold?: number;
  resetTimeoutMs?: number;
  now?: () => number;
  shouldTrip?: (error: unknown) => boolean;
}

export class CircuitOpenError extends Error {
  readonly circuitName: string;
  readonly retryAfterMs: number;

  constructor(circuitName: string, retryAfterMs: number) {
    super(`Circuit breaker "${circuitName}" is open (retry in ${Math.ceil(retryAfterMs / 1000)}s)`);
    this.name = "CircuitOpenError";
    this.circuitName = circuitName;
    this.retryAfterMs = retryAfterMs;
  }
}

export class CircuitBreaker {
  readonly name: string;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly now: () => number;
  private readonly shouldTrip: (error: unknown) => boolean;

  private state: CircuitState = "closed";
  private consecutiveFailures = 0;
  private openedAtMs: number | null = null;
  private halfOpenProbeInFlight = false;

  constructor(options: CircuitBreakerOptions) {
    this.name = options.name;
    this.failureThreshold = options.failureThreshold ?? 3;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 60_000;
    this.now = options.now ?? (() => Date.now());
    this.shouldTrip = options.shouldTrip ?? (() => true);
  }

  getState(): CircuitState {
    if (
      this.state === "open" &&
      this.openedAtMs !== null &&
      this.now() - this.openedAtMs >= this.resetTimeoutMs
    ) {
      return "half-open";
    }
    return this.state;
  }

  getFailureCount(): number {
    return this.consecutiveFailures;
  }

  reset(): void {
    this.state = "closed";
    this.consecutiveFailures = 0;
    this.openedAtMs = null;
    this.halfOpenProbeInFlight = false;
  }

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    const current = this.getState();

    if (current === "open") {
      const elapsed = this.openedAtMs !== null ? this.now() - this.openedAtMs : 0;
      const remaining = Math.max(0, this.resetTimeoutMs - elapsed);
      throw new CircuitOpenError(this.name, remaining);
    }

    if (current === "half-open") {
      if (this.halfOpenProbeInFlight) {
        throw new CircuitOpenError(this.name, 1_000);
      }
      this.state = "half-open";
      this.halfOpenProbeInFlight = true;
    }

    try {
      const result = await operation();
      this.recordSuccess();
      return result;
    } catch (error) {
      if (this.shouldTrip(error)) {
        this.recordFailure();
      }
      throw error;
    } finally {
      this.halfOpenProbeInFlight = false;
    }
  }

  private recordSuccess(): void {
    this.state = "closed";
    this.consecutiveFailures = 0;
    this.openedAtMs = null;
  }

  private recordFailure(): void {
    this.consecutiveFailures += 1;
    if (this.state === "half-open" || this.consecutiveFailures >= this.failureThreshold) {
      this.state = "open";
      this.openedAtMs = this.now();
    }
  }
}

export class UpstreamHttpError extends Error {
  readonly status: number;
  readonly provider: string;

  constructor(provider: string, status: number, message?: string) {
    super(message ?? `${provider} responded with HTTP ${status}`);
    this.name = "UpstreamHttpError";
    this.provider = provider;
    this.status = status;
  }
}

export function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

export interface FetchRetryOptions {
  provider: string;
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
}

function linkAbortSignal(target: AbortController, external?: AbortSignal | null): () => void {
  if (!external) {
    return () => {};
  }
  if (external.aborted) {
    target.abort(external.reason);
    return () => {};
  }
  const onAbort = () => target.abort(external.reason);
  external.addEventListener("abort", onAbort, { once: true });
  return () => external.removeEventListener("abort", onAbort);
}

/**
 * Fetches an upstream HTTP JSON/text resource with a bounded per-attempt timeout
 * (default 4 s) and bounded retries (default 1 retry on network error, timeout,
 * HTTP 429, or 5xx).
 */
export async function fetchWithTimeoutAndRetry(
  url: string,
  init: RequestInit | undefined,
  options: FetchRetryOptions
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 4_000;
  const retries = options.retries ?? 1;
  const retryDelayMs = options.retryDelayMs ?? 150;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  if (typeof fetchFn !== "function") {
    throw new Error(`Fetch implementation unavailable for ${options.provider}`);
  }

  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const unlink = linkAbortSignal(controller, init?.signal);
    const timer = setTimeout(() => {
      controller.abort(new Error(`${options.provider} request timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    try {
      const response = await fetchFn(url, {
        ...init,
        signal: controller.signal,
      });

      if (response.ok) {
        return response;
      }

      const httpError = new UpstreamHttpError(options.provider, response.status);
      if (!isRetryableHttpStatus(response.status) || attempt === retries) {
        throw httpError;
      }
      lastError = httpError;
    } catch (error) {
      if (error instanceof UpstreamHttpError && !isRetryableHttpStatus(error.status)) {
        throw error;
      }
      if (init?.signal?.aborted) {
        throw error;
      }
      lastError = error;
      if (attempt === retries) {
        throw error;
      }
    } finally {
      clearTimeout(timer);
      unlink();
    }

    if (retryDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`${options.provider} request failed after retries`);
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlMemoryCache<K, T> {
  private readonly store = new Map<K, CacheEntry<T>>();
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  getFresh(key: K): T | null {
    const entry = this.store.get(key);
    if (!entry) {
      return null;
    }
    if (this.now() >= entry.expiresAt) {
      return null;
    }
    return entry.value;
  }

  set(key: K, value: T, ttlMs: number): void {
    this.store.set(key, {
      value,
      expiresAt: this.now() + ttlMs,
    });
  }

  clear(): void {
    this.store.clear();
  }
}
