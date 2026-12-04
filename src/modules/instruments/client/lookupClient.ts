import type { InstrumentLookupResponse } from "../schemas";

export type LookupOnlineClientResult =
  | {
      ok: true;
      data: InstrumentLookupResponse;
    }
  | {
      ok: false;
      message: string;
    };

export async function searchInstrumentsOnline(
  query: string,
  fetchImpl?: typeof fetch
): Promise<LookupOnlineClientResult> {
  const fetchFn = fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);
  if (!fetchFn) {
    return {
      ok: false,
      message: "Network fetch unavailable. You can add this instrument manually.",
    };
  }

  const trimmed = query.trim();
  if (!trimmed) {
    return { ok: false, message: "Enter a symbol or instrument name first." };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);

  try {
    const response = await fetchFn("/api/v1/instruments/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: trimmed }),
      signal: controller.signal,
    });

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const apiMsg =
        payload &&
        typeof payload === "object" &&
        "error" in payload &&
        payload.error &&
        typeof payload.error === "object" &&
        "message" in payload.error &&
        typeof payload.error.message === "string"
          ? payload.error.message
          : null;
      return {
        ok: false,
        message:
          apiMsg ??
          `Online lookup unavailable (HTTP ${response.status}). You can add specs manually.`,
      };
    }

    if (
      !payload ||
      typeof payload !== "object" ||
      !("ok" in payload) ||
      payload.ok !== true ||
      !("data" in payload)
    ) {
      return {
        ok: false,
        message: "Unexpected response from lookup API. You can add specs manually.",
      };
    }

    const { instrumentLookupResponseSchema } = await import("../schemas");
    const parsed = instrumentLookupResponseSchema.safeParse(payload.data);
    if (!parsed.success) {
      return {
        ok: false,
        message: "Lookup results failed validation. You can add specs manually.",
      };
    }

    return { ok: true, data: parsed.data };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "AbortError"
        ? "Online lookup timed out."
        : "Unable to reach online lookup providers.";
    return {
      ok: false,
      message: `${reason} You can still add this instrument manually.`,
    };
  } finally {
    clearTimeout(timer);
  }
}
