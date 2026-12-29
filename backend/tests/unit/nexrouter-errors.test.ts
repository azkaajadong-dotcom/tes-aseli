import { describe, expect, it } from "vitest";
import { classifyProviderError, toAppError } from "@/lib/nexrouter/errors";

function err(overrides: Record<string, unknown>) {
  return Object.assign(new Error("provider failure"), overrides);
}

describe("provider error classification", () => {
  it("classifies HTTP statuses into categories", () => {
    expect(classifyProviderError(err({ status: 400 })).category).toBe("bad_request");
    expect(classifyProviderError(err({ status: 401 })).category).toBe("auth");
    expect(classifyProviderError(err({ status: 403 })).category).toBe("permission");
    expect(classifyProviderError(err({ status: 404 })).category).toBe("not_found");
    expect(classifyProviderError(err({ status: 408 })).category).toBe("timeout");
    expect(classifyProviderError(err({ status: 429 })).category).toBe("rate_limited");
    expect(classifyProviderError(err({ status: 500 })).category).toBe("server");
    expect(classifyProviderError(err({ status: 503 })).category).toBe("server");
  });

  it("classifies SDK timeout and connection error names", () => {
    expect(classifyProviderError(err({ name: "APIConnectionTimeoutError" })).category).toBe("timeout");
    expect(classifyProviderError(err({ name: "APIConnectionError" })).category).toBe("network");
  });

  it("marks only transient categories as retryable", () => {
    expect(classifyProviderError(err({ status: 429 })).retryable).toBe(true);
    expect(classifyProviderError(err({ status: 500 })).retryable).toBe(true);
    expect(classifyProviderError(err({ status: 408 })).retryable).toBe(true);
    expect(classifyProviderError(err({ name: "APIConnectionTimeoutError" })).retryable).toBe(true);
    expect(classifyProviderError(err({ name: "APIConnectionError" })).retryable).toBe(true);

    expect(classifyProviderError(err({ status: 401 })).retryable).toBe(false);
    expect(classifyProviderError(err({ status: 403 })).retryable).toBe(false);
    expect(classifyProviderError(err({ status: 404 })).retryable).toBe(false);
    expect(classifyProviderError(err({ status: 400 })).retryable).toBe(false);
    expect(classifyProviderError(err({ status: 422 })).retryable).toBe(false);
  });

  it("parses Retry-After seconds and dates", () => {
    const headers = new Headers({ "retry-after": "3" });
    expect(classifyProviderError(err({ status: 429, headers })).retryAfterSeconds).toBe(3);

    const future = new Date(Date.now() + 5000).toUTCString();
    const dateHeaders = new Headers({ "retry-after": future });
    const seconds = classifyProviderError(err({ status: 429, headers: dateHeaders })).retryAfterSeconds;
    expect(seconds).not.toBeNull();
    expect(seconds!).toBeGreaterThanOrEqual(0);
    expect(seconds!).toBeLessThanOrEqual(6);
  });

  it("captures provider request id", () => {
    expect(classifyProviderError(err({ status: 500, requestID: "req_123" })).providerRequestId).toBe(
      "req_123",
    );
  });

  it("maps categories to safe AppErrors without leaking provider details", () => {
    expect(toAppError(classifyProviderError(err({ status: 429 }))).code).toBe("RATE_LIMITED");
    expect(toAppError(classifyProviderError(err({ status: 500 }))).code).toBe("AI_UNAVAILABLE");
    expect(toAppError(classifyProviderError(err({ status: 401 }))).code).toBe("AI_UNAVAILABLE");
    const message = toAppError(classifyProviderError(err({ status: 500 }))).message;
    expect(message).not.toContain("provider failure");
  });
});
