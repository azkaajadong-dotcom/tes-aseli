import "server-only";
import { AppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/security/logger";

/**
 * Map Supabase Auth errors to safe AppErrors.
 *
 * Raw provider messages and statuses are never returned to clients; the
 * original error is attached only as an internal cause for server-side logs.
 */
export function mapAuthError(error: unknown, operation: string): AppError {
  const code = authErrorCode(error);
  const status = authErrorStatus(error);

  switch (code) {
    case "invalid_credentials":
      return new AppError("UNAUTHENTICATED", "Invalid email or password", {
        cause: { operation, code },
      });
    case "email_not_confirmed":
      return new AppError(
        "FORBIDDEN",
        "Email address has not been confirmed yet",
        { cause: { operation, code } },
      );
    case "user_already_exists":
    case "email_exists":
      return new AppError("CONFLICT", "An account with this email already exists", {
        cause: { operation, code },
      });
    case "weak_password":
      return new AppError("VALIDATION_ERROR", "Password does not meet security requirements", {
        cause: { operation, code },
      });
    case "email_address_invalid":
    case "validation_failed":
      return new AppError("VALIDATION_ERROR", "Invalid authentication input", {
        cause: { operation, code },
      });
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return new AppError("RATE_LIMITED", "Too many requests. Please try again later.", {
        cause: { operation, code },
      });
    case "signup_disabled":
    case "email_provider_disabled":
      return new AppError("FORBIDDEN", "Account registration is currently disabled", {
        cause: { operation, code },
      });
    case "user_banned":
      return new AppError("FORBIDDEN", "This account is not available", {
        cause: { operation, code },
      });
    default:
      logger.error("Unexpected authentication error", {
        operation,
        code,
        status,
        error: { name: errorName(error), message: errorMessage(error) },
      });
      return new AppError(
        "AUTH_UNAVAILABLE",
        "Authentication service is temporarily unavailable",
        { cause: { operation, code, status } },
      );
  }
}

function authErrorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function authErrorStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" ? status : undefined;
  }
  return undefined;
}

function errorName(error: unknown): string | undefined {
  return error instanceof Error ? error.name : undefined;
}

function errorMessage(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined;
}
