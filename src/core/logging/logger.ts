export type LogLevel = "info" | "warn" | "error";

export interface StructuredLogPayload {
  event: string;
  requestId?: string;
  method?: string;
  path?: string;
  status?: number;
  durationMs?: number;
  userId?: string | null;
  ip?: string;
  errorCode?: string;
  errorName?: string;
  message?: string;
  meta?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN =
  /^(authorization|cookie|set-cookie|password|secret|token|api[-_]?key|database[-_]?url|auth[-_]?secret)$/i;
const CREDENTIAL_URL_PATTERN = /([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^:\s/]+):([^@\s/]+)@/g;

export function sanitizeString(value: string): string {
  return value.replace(CREDENTIAL_URL_PATTERN, "$1[REDACTED]@");
}

export function sanitizeForLog(value: unknown, depth = 0): unknown {
  if (depth > 4) {
    return "[Truncated]";
  }
  if (typeof value === "string") {
    return sanitizeString(value);
  }
  if (
    value === null ||
    value === undefined ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeString(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeForLog(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY_PATTERN.test(key) ? "[REDACTED]" : sanitizeForLog(entry, depth + 1);
    }
    return out;
  }
  return String(value);
}

function writeLog(level: LogLevel, payload: StructuredLogPayload): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    ...(sanitizeForLog(payload) as Record<string, unknown>),
  };

  const serialized = JSON.stringify(entry);
  if (level === "error") {
    console.error(serialized);
  } else if (level === "warn") {
    console.warn(serialized);
  } else {
    console.info(serialized);
  }
}

export const logger = {
  info(payload: StructuredLogPayload): void {
    writeLog("info", payload);
  },
  warn(payload: StructuredLogPayload): void {
    writeLog("warn", payload);
  },
  error(payload: StructuredLogPayload): void {
    writeLog("error", payload);
  },
};
