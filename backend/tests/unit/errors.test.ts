import { describe, expect, it } from "vitest";
import {
  AppError,
  conflict,
  forbidden,
  isAppError,
  notFound,
  toErrorResponse,
  unauthenticated,
  validationError,
} from "@/lib/errors/app-error";
import { __redactForTests as redact } from "@/lib/security/logger";

describe("error envelope", () => {
  it("maps known error codes to HTTP statuses", () => {
    expect(unauthenticated().status).toBe(401);
    expect(forbidden().status).toBe(403);
    expect(notFound("Project").status).toBe(404);
    expect(validationError({ field: "name" }).status).toBe(422);
    expect(conflict("exists").status).toBe(409);
  });

  it("hides internal details for unexpected errors", () => {
    const internal = new Error("connection string leaked");
    const { status, body, logError } = toErrorResponse(internal);
    expect(status).toBe(500);
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.message).toBe("An unexpected error occurred");
    expect(JSON.stringify(body)).not.toContain("connection string leaked");
    expect(logError).toBe(internal);
  });

  it("preserves safe AppError details", () => {
    const error = validationError([{ path: "name", message: "Required" }]);
    const { status, body } = toErrorResponse(error);
    expect(status).toBe(422);
    expect(body.error.details).toEqual([{ path: "name", message: "Required" }]);
  });

  it("does not serialize internal cause into the response", () => {
    const error = new AppError("INTERNAL_ERROR", "Something failed", {
      cause: new Error("secret sql detail"),
    });
    const { body } = toErrorResponse(error);
    expect(JSON.stringify(body)).not.toContain("secret sql detail");
  });

  it("detects AppError instances", () => {
    expect(isAppError(new AppError("NOT_FOUND", "x"))).toBe(true);
    expect(isAppError(new Error("x"))).toBe(false);
  });
});

describe("logger redaction", () => {
  it("redacts sensitive keys recursively", () => {
    const result = redact({
      apiKey: "sk-secret",
      nested: {
        authorization: "Bearer abc",
        prompt: "internal system prompt",
        safe: "visible",
      },
      list: [{ token: "abc" }],
    }) as Record<string, unknown>;

    expect(result.apiKey).toBe("[redacted]");
    const nested = result.nested as Record<string, unknown>;
    expect(nested.authorization).toBe("[redacted]");
    expect(nested.prompt).toBe("[redacted]");
    expect(nested.safe).toBe("visible");
    expect((result.list as Array<Record<string, unknown>>)[0]?.token).toBe(
      "[redacted]",
    );
  });

  it("leaves non-sensitive values intact", () => {
    expect(redact({ userId: "abc", count: 3 })).toEqual({
      userId: "abc",
      count: 3,
    });
  });
});
