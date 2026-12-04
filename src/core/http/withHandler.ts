import { type z } from "zod";
import { logger } from "@/core/logging/logger";
import { jsonError, jsonOk } from "./envelope";
import { mapErrorToHttp, RateLimitedError, UnauthenticatedError, ValidationError } from "./errors";
import {
  defaultRateLimiter,
  extractClientIp,
  type InMemoryRateLimiter,
  type RateLimitRule,
} from "./rateLimit";

const MAX_JSON_BODY_BYTES = 262_144;

const HANDLER_RESULT_SYMBOL = Symbol("HandlerResult");

export type AuthMode = "public" | "optional" | "user";

export interface AuthSession {
  userId: string;
  email?: string | null;
  source: "session" | "bearer";
}

export type AuthResolver = (req: Request) => Promise<AuthSession | null>;

let defaultAuthResolver: AuthResolver | null = null;

export function setDefaultAuthResolver(resolver: AuthResolver | null): void {
  defaultAuthResolver = resolver;
}

export interface HandlerResult<T> {
  readonly [HANDLER_RESULT_SYMBOL]: true;
  data: T;
  status?: number;
  cached?: boolean;
  headers?: HeadersInit;
  meta?: Record<string, unknown>;
}

export function okResult<T>(
  data: T,
  options?: Omit<HandlerResult<T>, typeof HANDLER_RESULT_SYMBOL | "data">
): HandlerResult<T> {
  return {
    [HANDLER_RESULT_SYMBOL]: true,
    data,
    ...options,
  };
}

function isHandlerResult<T>(value: unknown): value is HandlerResult<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    HANDLER_RESULT_SYMBOL in value &&
    (value as Record<symbol, unknown>)[HANDLER_RESULT_SYMBOL] === true
  );
}

export interface RateLimitConfig extends RateLimitRule {
  keyPrefix?: string;
  limiter?: InMemoryRateLimiter;
}

export interface HandlerContext<TQuery, TBody, TParams> {
  req: Request;
  requestId: string;
  ip: string;
  query: TQuery;
  body: TBody;
  params: TParams;
  auth: AuthSession | null;
}

export interface WithHandlerOptions<
  TQuery = undefined,
  TBody = undefined,
  TParams = Record<string, string | string[] | undefined>,
> {
  auth?: AuthMode;
  authResolver?: AuthResolver;
  querySchema?: z.ZodType<TQuery>;
  bodySchema?: z.ZodType<TBody>;
  paramsSchema?: z.ZodType<TParams>;
  rateLimit?: RateLimitConfig;
  status?: number;
}

export interface NextRouteContext {
  params?: Promise<Record<string, string | string[] | undefined>>;
}

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/;

function resolveRequestId(req: Request): string {
  const incoming = req.headers.get("x-request-id")?.trim();
  if (incoming && REQUEST_ID_PATTERN.test(incoming)) {
    return incoming;
  }
  return crypto.randomUUID();
}

function parseSearchParams(urlString: string): Record<string, string | string[]> {
  const url = new URL(urlString);
  const result: Record<string, string | string[]> = {};

  for (const key of url.searchParams.keys()) {
    const allValues = url.searchParams.getAll(key);
    if (allValues.length > 1) {
      result[key] = allValues;
    } else if (allValues.length === 1 && allValues[0] !== undefined) {
      result[key] = allValues[0];
    }
  }

  return result;
}

async function parseJsonBody(req: Request): Promise<unknown> {
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
    throw new ValidationError("Request payload exceeds maximum allowed size");
  }
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_JSON_BODY_BYTES) {
    throw new ValidationError("Request payload exceeds maximum allowed size");
  }
  if (raw.trim() === "") {
    return {};
  }
  return JSON.parse(raw) as unknown;
}

export function withHandler<
  TOutput = unknown,
  TQuery = undefined,
  TBody = undefined,
  TParams = Record<string, string | string[] | undefined>,
>(
  options: WithHandlerOptions<TQuery, TBody, TParams>,
  handler: (
    ctx: HandlerContext<TQuery, TBody, TParams>
  ) =>
    | Promise<TOutput | HandlerResult<TOutput> | Response>
    | TOutput
    | HandlerResult<TOutput>
    | Response
) {
  return async function routeHandler(
    req: Request,
    routeContext?: NextRouteContext
  ): Promise<Response> {
    const requestId = resolveRequestId(req);
    const ip = extractClientIp(req);
    const startedAt = Date.now();
    const rateLimitHeaders: Record<string, string> = {};
    const urlPath = (() => {
      try {
        return new URL(req.url).pathname;
      } catch {
        return "/api";
      }
    })();

    try {
      if (options.rateLimit) {
        const limiter = options.rateLimit.limiter ?? defaultRateLimiter;
        const prefix = options.rateLimit.keyPrefix ?? new URL(req.url).pathname;
        const decision = limiter.consume(`${prefix}:${ip}`, {
          limit: options.rateLimit.limit,
          windowMs: options.rateLimit.windowMs,
        });

        rateLimitHeaders["X-RateLimit-Limit"] = String(decision.limit);
        rateLimitHeaders["X-RateLimit-Remaining"] = String(decision.remaining);
        rateLimitHeaders["X-RateLimit-Reset"] = String(Math.ceil(decision.resetAt / 1000));

        if (!decision.allowed) {
          throw new RateLimitedError("Rate limit exceeded", decision.retryAfterSeconds);
        }
      }

      const authMode = options.auth ?? "public";
      let auth: AuthSession | null = null;
      if (authMode !== "public") {
        const resolver = options.authResolver ?? defaultAuthResolver;
        auth = resolver ? await resolver(req) : null;
        if (authMode === "user" && !auth) {
          throw new UnauthenticatedError();
        }
      }

      const rawParams = routeContext?.params ? await routeContext.params : {};
      const params = options.paramsSchema
        ? options.paramsSchema.parse(rawParams)
        : (rawParams as TParams);

      const query = options.querySchema
        ? options.querySchema.parse(parseSearchParams(req.url))
        : (undefined as TQuery);

      const body = options.bodySchema
        ? options.bodySchema.parse(await parseJsonBody(req))
        : (undefined as TBody);

      const result = await handler({
        req,
        requestId,
        ip,
        query,
        body,
        params,
        auth,
      });

      if (process.env.NODE_ENV === "production") {
        logger.info({
          event: "api.request",
          requestId,
          method: req.method,
          path: urlPath,
          status:
            result instanceof Response
              ? result.status
              : isHandlerResult(result)
                ? (result.status ?? options.status ?? 200)
                : (options.status ?? 200),
          durationMs: Date.now() - startedAt,
          userId: auth?.userId ?? null,
        });
      }

      if (result instanceof Response) {
        const headers = new Headers(result.headers);
        if (!headers.has("X-Request-Id")) {
          headers.set("X-Request-Id", requestId);
        }
        for (const [key, value] of Object.entries(rateLimitHeaders)) {
          if (!headers.has(key)) {
            headers.set(key, value);
          }
        }
        return new Response(result.body, {
          status: result.status,
          statusText: result.statusText,
          headers,
        });
      }

      if (isHandlerResult<TOutput>(result)) {
        const headers = new Headers(result.headers);
        for (const [key, value] of Object.entries(rateLimitHeaders)) {
          if (!headers.has(key)) {
            headers.set(key, value);
          }
        }
        return jsonOk(result.data, {
          requestId,
          cached: result.cached,
          status: result.status ?? options.status,
          headers,
          meta: result.meta,
        });
      }

      return jsonOk(result, {
        requestId,
        status: options.status,
        headers: rateLimitHeaders,
      });
    } catch (error: unknown) {
      const mapped = mapErrorToHttp(error);
      if (mapped.isUnexpected) {
        logger.error({
          event: "api.unhandled_error",
          requestId,
          method: req.method,
          path: urlPath,
          status: mapped.status,
          durationMs: Date.now() - startedAt,
          errorCode: mapped.body.code,
          errorName: error instanceof Error ? error.name : "UnknownError",
          message: error instanceof Error ? error.message : String(error),
        });
      } else if (process.env.NODE_ENV === "production") {
        logger.warn({
          event: "api.client_error",
          requestId,
          method: req.method,
          path: urlPath,
          status: mapped.status,
          durationMs: Date.now() - startedAt,
          errorCode: mapped.body.code,
        });
      }

      const headers = new Headers(rateLimitHeaders);
      if (mapped.headers) {
        for (const [key, value] of Object.entries(mapped.headers)) {
          headers.set(key, value);
        }
      }

      return jsonError(mapped.body, {
        requestId,
        status: mapped.status,
        headers,
      });
    }
  };
}
