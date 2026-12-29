import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors/app-error";
import { logger } from "@/lib/security/logger";

/**
 * Wrap a route handler so thrown AppErrors (and unexpected errors) become
 * consistent JSON error responses and are logged without leaking internals.
 */
export function withErrorHandling<Args extends unknown[]>(
  handler: (request: Request, ...args: Args) => Promise<Response>,
): (request: Request, ...args: Args) => Promise<Response> {
  return async (request: Request, ...args: Args): Promise<Response> => {
    try {
      return await handler(request, ...args);
    } catch (error) {
      const { status, body, logError, headers } = toErrorResponse(error);
      const level = status >= 500 ? "error" : "warn";
      logger[level]("API request failed", {
        method: request.method,
        path: new URL(request.url).pathname,
        status,
        code: body.error.code,
        error: logError,
      });
      return NextResponse.json(body, {
        status,
        headers: { "Cache-Control": "private, no-store", ...(headers ?? {}) },
      });
    }
  };
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/**
 * Successful API response envelope:
 *   { data: ... }                 for a single resource or plain payload
 *   { data: [...], meta: {...} }  for paginated lists
 *
 * API responses are private per user and must never be cached by shared
 * caches, so every success response carries Cache-Control: private, no-store.
 */
export function jsonOk<T>(
  data: T,
  status = 200,
  meta?: PaginationMeta,
): NextResponse {
  return NextResponse.json(
    meta ? { data, meta } : { data },
    {
      status,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}

/** 204 No Content response (used for successful deletes and logout). */
export function jsonNoContent(): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "private, no-store" },
  });
}
