/**
 * Structured error handling for API route handlers and services.
 *
 * Every API response uses one consistent envelope:
 *   { error: { code, message, details? } }
 *
 * Internal details (stack traces, SQL errors, upstream messages) are logged
 * server-side and never returned to clients.
 */

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "AI_UNAVAILABLE"
  | "AI_INVALID_OUTPUT"
  | "AUTH_UNAVAILABLE"
  | "INTERNAL_ERROR";

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_ERROR: 422,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  AI_UNAVAILABLE: 502,
  AI_INVALID_OUTPUT: 502,
  AUTH_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly status: number;
  /** Safe, non-sensitive details that may be shown to the client. */
  public readonly details?: unknown;
  /** Optional safe HTTP response headers (e.g. Retry-After on 429). */
  public readonly headers?: Record<string, string>;
  /** Internal-only context; never serialized to the client. */
  public override readonly cause?: unknown;

  constructor(
    code: ErrorCode,
    message: string,
    options?: { details?: unknown; cause?: unknown; headers?: Record<string, string> },
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = options?.details;
    this.headers = options?.headers;
    this.cause = options?.cause;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function unauthenticated(
  message = "Authentication required",
): AppError {
  return new AppError("UNAUTHENTICATED", message);
}

export function forbidden(
  message = "You do not have permission to perform this action",
): AppError {
  return new AppError("FORBIDDEN", message);
}

export function notFound(resource = "Resource"): AppError {
  return new AppError("NOT_FOUND", `${resource} not found`);
}

export function validationError(
  details: unknown,
  message = "Invalid request payload",
): AppError {
  return new AppError("VALIDATION_ERROR", message, { details });
}

export function conflict(message: string): AppError {
  return new AppError("CONFLICT", message);
}

export interface ErrorResponseBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

/**
 * Convert any thrown value into a client-safe error envelope plus HTTP status.
 * Unknown errors are reported as generic INTERNAL_ERROR; the raw error is
 * returned separately for server-side logging.
 */
export function toErrorResponse(error: unknown): {
  status: number;
  body: ErrorResponseBody;
  logError: unknown;
  headers?: Record<string, string>;
} {
  if (isAppError(error)) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      },
      logError: error.cause ?? error,
      ...(error.headers ? { headers: error.headers } : {}),
    };
  }

  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred",
      },
    },
    logError: error,
  };
}
