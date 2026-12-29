/**
 * Browser API client for the KARSAVENA API.
 *
 * The UI talks to the same versioned JSON API that external clients use:
 *   - success envelope: { data: T, meta?: {...} }
 *   - error envelope:   { error: { code, message, details? } }
 *
 * Requests are same-origin with the session cookie; never a service-role key.
 */

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiListMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiResult<T> {
  data: T;
  meta?: ApiListMeta;
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<ApiResult<T>> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json", ...(options.headers ?? {}) };
  let body: string | undefined;
  if (options.body !== undefined && method !== "GET" && method !== "DELETE") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  } else if (method === "POST") {
    headers["Content-Type"] = "application/json";
    body = "{}";
  }

  let response: Response;
  try {
    response = await fetch(path, { method, headers, body, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Network error — please try again.");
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
    throw new ApiError(
      response.status,
      err?.code ?? "ERROR",
      err?.message ?? `Request failed (${response.status})`,
      err?.details,
    );
  }

  if (payload && typeof payload === "object" && "data" in payload) {
    const p = payload as { data: T; meta?: ApiListMeta };
    return { data: p.data, meta: p.meta };
  }
  return { data: payload as T };
}

/** POST helper with an Idempotency-Key header (required by AI routes). */
export function postWithIdempotency<T>(path: string, body: unknown, key = newIdempotencyKey()) {
  return apiFetch<T>(path, { method: "POST", body, headers: { "Idempotency-Key": key } });
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 422 && error.details) {
      const details = error.details as Array<{ path?: string; message?: string }>;
      if (Array.isArray(details) && details.length > 0) {
        return details.map((d) => (d.path ? `${d.path}: ${d.message ?? ""}` : d.message ?? "")).join("; ");
      }
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong";
}
