import { ZodError } from "zod";

export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "RATE_LIMITED",
  "PROVIDER_UNAVAILABLE",
  "INTERNAL",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const ERROR_STATUS_MAP: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  PROVIDER_UNAVAILABLE: 502,
  INTERNAL: 500,
};

export interface ApiErrorDetail {
  path?: string;
  message: string;
  code?: string;
}

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  details?: ApiErrorDetail[];
}

export interface AppErrorOptions {
  code: ErrorCode;
  message: string;
  status?: number;
  details?: ApiErrorDetail[];
  headers?: Record<string, string>;
  cause?: unknown;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: ApiErrorDetail[];
  readonly headers?: Record<string, string>;

  constructor(options: AppErrorOptions) {
    super(options.message, { cause: options.cause });
    this.name = new.target.name;
    this.code = options.code;
    this.status = options.status ?? ERROR_STATUS_MAP[options.code];
    this.details = options.details;
    this.headers = options.headers;
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed", details?: ApiErrorDetail[]) {
    super({ code: "VALIDATION_ERROR", message, details });
  }
}

export class UnauthenticatedError extends AppError {
  constructor(message = "Authentication required") {
    super({ code: "UNAUTHENTICATED", message });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action") {
    super({ code: "FORBIDDEN", message });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super({ code: "NOT_FOUND", message });
  }
}

export class RateLimitedError extends AppError {
  readonly retryAfterSeconds?: number;

  constructor(message = "Too many requests", retryAfterSeconds?: number) {
    super({
      code: "RATE_LIMITED",
      message,
      headers:
        retryAfterSeconds !== undefined
          ? { "Retry-After": String(Math.max(1, Math.ceil(retryAfterSeconds))) }
          : undefined,
    });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ProviderUnavailableError extends AppError {
  constructor(message = "Upstream provider is unavailable", details?: ApiErrorDetail[]) {
    super({ code: "PROVIDER_UNAVAILABLE", message, details });
  }
}

export class InternalError extends AppError {
  constructor(message = "Internal server error", cause?: unknown) {
    super({ code: "INTERNAL", message, cause });
  }
}

export interface MappedHttpError {
  status: number;
  body: ApiErrorBody;
  headers?: Record<string, string>;
  isUnexpected: boolean;
}

export function formatZodIssues(error: ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join(".") : undefined,
    message: issue.message,
    code: issue.code,
  }));
}

export function mapErrorToHttp(error: unknown): MappedHttpError {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        code: error.code,
        message: error.message,
        ...(error.details && error.details.length > 0 ? { details: error.details } : {}),
      },
      headers: error.headers,
      isUnexpected: error.status >= 500,
    };
  }

  if (error instanceof ZodError) {
    return {
      status: ERROR_STATUS_MAP.VALIDATION_ERROR,
      body: {
        code: "VALIDATION_ERROR",
        message: "Validation failed",
        details: formatZodIssues(error),
      },
      isUnexpected: false,
    };
  }

  if (error instanceof SyntaxError) {
    return {
      status: ERROR_STATUS_MAP.VALIDATION_ERROR,
      body: {
        code: "VALIDATION_ERROR",
        message: "Invalid JSON request body",
      },
      isUnexpected: false,
    };
  }

  return {
    status: ERROR_STATUS_MAP.INTERNAL,
    body: {
      code: "INTERNAL",
      message: "Internal server error",
    },
    isUnexpected: true,
  };
}
