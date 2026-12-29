import { AppError } from "@/lib/errors/app-error";

/**
 * NexRouter / provider error classification.
 *
 * Every failure is mapped to a stable, safe category. Raw provider messages,
 * response bodies and credentials are never returned to callers or logged.
 */

export type ProviderErrorCategory =
  | "bad_request"
  | "auth"
  | "permission"
  | "not_found"
  | "timeout"
  | "rate_limited"
  | "server"
  | "network"
  | "invalid_response";

export interface ProviderErrorInfo {
  category: ProviderErrorCategory;
  status: number | undefined;
  /** Seconds to wait before retrying (from Retry-After), when provided. */
  retryAfterSeconds: number | null;
  providerRequestId: string | null;
  /** Retryable only for transient failures. */
  retryable: boolean;
  code: string | null;
}

const RETRYABLE: ReadonlySet<ProviderErrorCategory> = new Set([
  "timeout",
  "rate_limited",
  "server",
  "network",
]);

interface ErrorLike {
  status?: unknown;
  code?: unknown;
  type?: unknown;
  requestID?: unknown;
  headers?: unknown;
  error?: unknown;
  name?: unknown;
}

function headerValue(headers: unknown, name: string): string | null {
  if (typeof headers !== "object" || headers === null) return null;
  const h = headers as { get?: (key: string) => string | null } & Record<string, unknown>;
  if (typeof h.get === "function") {
    const value = h.get(name);
    return typeof value === "string" ? value : null;
  }
  const direct = h[name] ?? h[name.toLowerCase()];
  return typeof direct === "string" ? direct : null;
}

function parseRetryAfter(headers: unknown): number | null {
  const raw = headerValue(headers, "retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const date = Date.parse(raw);
  if (Number.isFinite(date)) {
    return Math.max(0, Math.ceil((date - Date.now()) / 1000));
  }
  return null;
}

function nestedErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const inner = (error as { error?: unknown }).error;
  if (typeof inner !== "object" || inner === null) return null;
  const code = (inner as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

/** Classify an error thrown by the provider SDK (or a fetch failure). */
export function classifyProviderError(error: unknown): ProviderErrorInfo {
  const e = (typeof error === "object" && error !== null ? error : {}) as ErrorLike;
  const status = typeof e.status === "number" ? e.status : undefined;
  // The SDK's timeout error class does not set a custom `.name`; fall back to
  // the constructor name so real and mocked SDK errors classify identically.
  const ctorName =
    typeof error === "object" && error !== null
      ? (error as { constructor?: { name?: unknown } }).constructor?.name
      : undefined;
  const name =
    typeof e.name === "string" && e.name !== "Error"
      ? e.name
      : typeof ctorName === "string"
        ? ctorName
        : "";
  const code = typeof e.code === "string" ? e.code : nestedErrorCode(e.error);
  const providerRequestId = typeof e.requestID === "string" ? e.requestID : null;
  const retryAfterSeconds = parseRetryAfter(e.headers);

  let category: ProviderErrorCategory;
  if (name === "APIConnectionTimeoutError" || code === "ETIMEDOUT") {
    category = "timeout";
  } else if (status === undefined && (name === "APIConnectionError" || name === "FetchError")) {
    category = "network";
  } else if (status === 400 || status === 422) {
    category = "bad_request";
  } else if (status === 401) {
    category = "auth";
  } else if (status === 403) {
    category = "permission";
  } else if (status === 404) {
    category = "not_found";
  } else if (status === 408) {
    category = "timeout";
  } else if (status === 429) {
    category = "rate_limited";
  } else if (status !== undefined && status >= 500) {
    category = "server";
  } else {
    category = "network";
  }

  return {
    category,
    status,
    retryAfterSeconds,
    providerRequestId,
    retryable: RETRYABLE.has(category),
    code,
  };
}

/** Map a provider error to a safe client-facing AppError. */
export function toAppError(info: ProviderErrorInfo): AppError {
  switch (info.category) {
    case "rate_limited":
      return new AppError("RATE_LIMITED", "AI service is busy; please try again later", {
        cause: { provider: info },
      });
    case "invalid_response":
      return new AppError("AI_INVALID_OUTPUT", "AI service returned an invalid response", {
        cause: { provider: info },
      });
    default:
      return new AppError("AI_UNAVAILABLE", "AI service is temporarily unavailable", {
        cause: { provider: info },
      });
  }
}
