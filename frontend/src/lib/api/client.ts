/**
 * KARSAVENA API client.
 *
 * The browser talks to the frontend BFF (`/api/backend/*`), which proxies to
 * the backend API with the Supabase session cookies. Every response uses the
 * backend envelope contract:
 *   success:  { data: T, meta?: { page, pageSize, total, totalPages } }
 *   error:    { error: { code, message, details? } }
 *
 * No auth token is ever stored or passed in JavaScript — the session is an
 * HttpOnly cookie handled by the BFF.
 */

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiResult<T> {
  data: T;
  meta?: ApiMeta;
}

export type QueryValue = string | number | boolean | undefined | null;

/** Build a query string, skipping undefined/null/empty values. */
export function queryString(params: Record<string, QueryValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

/** Fired when an authenticated request returns 401 so the app can return to sign-in. */
export const UNAUTHENTICATED_EVENT = "karsavena:unauthenticated";

function notifyUnauthenticated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(UNAUTHENTICATED_EVENT));
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  /** JSON body. `undefined` sends no body. */
  body?: unknown;
  headers?: Record<string, string>;
  /** Set false for endpoints where 401 is an expected result (e.g. session bootstrap). */
  notifyUnauthenticated?: boolean;
  signal?: AbortSignal;
}

/** Fetch through the BFF with the JSON envelope contract. */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<ApiResult<T>> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json", ...(options.headers ?? {}) };
  let body: string | undefined;
  if (options.body !== undefined && method !== "GET" && method !== "DELETE") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  } else if (method === "POST" && options.body === undefined) {
    headers["Content-Type"] = "application/json";
    body = "{}";
  }

  let response: Response;
  try {
    response = await fetch(`/api/backend${path}`, {
      method,
      headers,
      body,
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "NETWORK_ERROR", "Network error — check your connection and try again.");
  }

  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const envelope = payload as { error?: { code?: string; message?: string; details?: unknown } } | null;
    const err = envelope?.error;
    const apiError = new ApiError(
      response.status,
      err?.code ?? "ERROR",
      err?.message ?? `Request failed (${response.status})`,
      err?.details,
    );
    if (response.status === 401 && options.notifyUnauthenticated !== false) notifyUnauthenticated();
    throw apiError;
  }

  if (payload && typeof payload === "object" && "data" in payload) {
    const p = payload as { data: T; meta?: ApiMeta };
    return { data: p.data, meta: p.meta };
  }
  return { data: payload as T };
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** POST with an Idempotency-Key header (required by every AI route). */
export function postWithIdempotency<T>(path: string, body: unknown, key = newIdempotencyKey()): Promise<ApiResult<T>> {
  return apiFetch<T>(path, { method: "POST", body, headers: { "Idempotency-Key": key } });
}

/** Human-readable message; validation issues (422) and rate limits keep their important details. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 422 && Array.isArray(error.details) && error.details.length > 0) {
      const parts = (error.details as Array<{ path?: string; message?: string }>)
        .map((d) => (d.path ? `${d.path}: ${d.message ?? ""}` : (d.message ?? "")))
        .filter(Boolean);
      if (parts.length) return parts.join("; ");
    }
    if (error.status === 429 && error.details && typeof error.details === "object") {
      const retry = (error.details as { retryAfterSeconds?: number }).retryAfterSeconds;
      if (typeof retry === "number" && retry > 0) {
        return `${error.message} (try again in ${retry}s)`;
      }
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong";
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}

export function isRateLimited(error: unknown): boolean {
  return error instanceof ApiError && error.status === 429;
}

/** True for AI provider / preflight / invalid-output failures (502). */
export function isAiUnavailable(error: unknown): boolean {
  return error instanceof ApiError && (error.code === "AI_UNAVAILABLE" || error.code === "AI_INVALID_OUTPUT" || error.status === 502);
}
