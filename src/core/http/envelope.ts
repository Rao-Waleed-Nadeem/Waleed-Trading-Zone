import { NextResponse } from "next/server";
import type { ApiErrorBody } from "./errors";

export interface ApiMeta {
  requestId: string;
  cached?: boolean;
  [key: string]: unknown;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiFailure {
  ok: false;
  error: ApiErrorBody;
  meta: {
    requestId: string;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export function ok<T>(
  data: T,
  meta: { requestId: string; cached?: boolean } & Record<string, unknown>
): ApiSuccess<T> {
  return {
    ok: true,
    data,
    meta: {
      cached: false,
      ...meta,
    },
  };
}

export function fail(error: ApiErrorBody, meta: { requestId: string }): ApiFailure {
  return {
    ok: false,
    error,
    meta: {
      requestId: meta.requestId,
    },
  };
}

export interface JsonOkOptions {
  requestId: string;
  cached?: boolean;
  status?: number;
  headers?: HeadersInit;
  meta?: Record<string, unknown>;
}

export function jsonOk<T>(data: T, options: JsonOkOptions): NextResponse<ApiSuccess<T>> {
  const headers = new Headers(options.headers);
  headers.set("X-Request-Id", options.requestId);

  return NextResponse.json(
    ok(data, {
      ...options.meta,
      requestId: options.requestId,
      cached: options.cached ?? false,
    }),
    {
      status: options.status ?? 200,
      headers,
    }
  );
}

export interface JsonErrorOptions {
  requestId: string;
  status: number;
  headers?: HeadersInit;
}

export function jsonError(
  error: ApiErrorBody,
  options: JsonErrorOptions
): NextResponse<ApiFailure> {
  const headers = new Headers(options.headers);
  headers.set("X-Request-Id", options.requestId);

  return NextResponse.json(fail(error, { requestId: options.requestId }), {
    status: options.status,
    headers,
  });
}
