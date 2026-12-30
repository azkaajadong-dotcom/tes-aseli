import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { resetServerEnvCache } from "@/lib/env/server";
import { createChatCompletion, ProviderCallError } from "@/lib/nexrouter/client";

/**
 * Mocked-provider tests for the NexRouter client.
 *
 * The `openai` module is mocked so no network request is ever made. These
 * tests verify timeout handling, bounded retries, Retry-After, non-retryable
 * errors, fallback model usage and malformed-response handling.
 */

const createMock = vi.fn();
const clientConstructorCalls: Array<Record<string, unknown>> = [];

vi.mock("openai", () => {
  class MockOpenAI {
    chat = { completions: { create: createMock } };
    constructor(public options: unknown) {
      clientConstructorCalls.push(options as Record<string, unknown>);
    }
  }
  class APIConnectionError extends Error {}
  class APIConnectionTimeoutError extends APIConnectionError {}
  class APIError extends Error {
    status: number;
    constructor(status: number, message = "api error") {
      super(message);
      this.status = status;
    }
  }
  class RateLimitError extends APIError {
    headers: Headers;
    constructor(headers = new Headers()) {
      super(429);
      this.headers = headers;
    }
  }
  class BadRequestError extends APIError {}
  class AuthenticationError extends APIError {}
  class PermissionDeniedError extends APIError {}
  class NotFoundError extends APIError {}
  class UnprocessableEntityError extends APIError {}
  class InternalServerError extends APIError {}
  return {
    default: MockOpenAI,
    APIConnectionError,
    APIConnectionTimeoutError,
    APIError,
    RateLimitError,
    BadRequestError,
    AuthenticationError,
    PermissionDeniedError,
    NotFoundError,
    UnprocessableEntityError,
    InternalServerError,
  };
});

// Reduce backoff waits for tests.
vi.mock("@/lib/nexrouter/client", async (importOriginal) => {
  return await importOriginal();
});

const BASE_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
  NEXROUTER_API_KEY: "test-key-not-real",
  NEXROUTER_BASE_URL: "https://api.nexrouter.test/v1",
  NEXROUTER_MODEL_BALANCED: "vendor/model-a",
  NEXROUTER_MAX_RETRIES: "2",
  NEXROUTER_TIMEOUT_MS: "5000",
};

function completion(overrides: Record<string, unknown> = {}) {
  return {
    id: "chatcmpl-1",
    model: "vendor/model-a",
    choices: [{ message: { content: '{"ok":true}' }, finish_reason: "stop" }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    ...overrides,
  };
}

describe("NexRouter client (mocked provider)", () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    clientConstructorCalls.length = 0;
    delete process.env.NEXROUTER_ACCOUNTS;
    resetServerEnvCache();
    Object.assign(process.env, BASE_ENV);
  });

  afterEach(() => {
    process.env = { ...original };
    resetServerEnvCache();
  });

  it("returns content, normalized usage and provider request id on success", async () => {
    createMock.mockResolvedValue(completion());
    const result = await createChatCompletion({
      model: "vendor/model-a",
      messages: [
        { role: "system", content: "s" },
        { role: "user", content: "u" },
      ],
      maxOutputTokens: 100,
    });
    expect(result.content).toBe('{"ok":true}');
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 5, totalTokens: 15 });
    expect(result.providerRequestId).toBe("chatcmpl-1");
    expect(result.retryCount).toBe(0);
    expect(result.fallbackUsed).toBe(false);
  });

  it("applies only supported parameters based on model capabilities", async () => {
    createMock.mockResolvedValue(completion());
    await createChatCompletion({
      model: "vendor/model-a",
      messages: [{ role: "user", content: "u" }],
      maxOutputTokens: 64,
      temperature: 0.2,
      responseFormat: { type: "json_schema", name: "out", schema: { type: "object" } },
    });
    const payload = createMock.mock.calls[0]![0] as Record<string, unknown>;
    // Default capabilities: no structuredOutputs, so falls back to json_object.
    expect(payload.response_format).toEqual({ type: "json_object" });
    expect(payload.max_completion_tokens).toBe(64);
    expect(payload.temperature).toBe(0.2);
  });

  it("uses json_schema when the model profile supports structured outputs", async () => {
    process.env.NEXROUTER_MODEL_CAPABILITIES = JSON.stringify({
      "vendor/model-a": { structuredOutputs: true, temperature: false },
    });
    resetServerEnvCache();
    createMock.mockResolvedValue(completion());
    await createChatCompletion({
      model: "vendor/model-a",
      messages: [{ role: "user", content: "u" }],
      maxOutputTokens: 64,
      temperature: 0.2,
      responseFormat: { type: "json_schema", name: "out", schema: { type: "object" } },
    });
    const payload = createMock.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload.response_format).toEqual({
      type: "json_schema",
      json_schema: { name: "out", schema: { type: "object" }, strict: true },
    });
    // temperature is unsupported for this model profile and is omitted.
    expect(payload.temperature).toBeUndefined();
  });

  it("does not retry authentication (401) failures", async () => {
    const { AuthenticationError } = await import("openai");
    createMock.mockRejectedValue(
      new (AuthenticationError as unknown as new (s: number, e: unknown, m: string) => Error)(401, {}, "bad key"),
    );
    await expect(
      createChatCompletion({ model: "vendor/model-a", messages: [{ role: "user", content: "u" }], maxOutputTokens: 10 }),
    ).rejects.toBeInstanceOf(ProviderCallError);
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry unknown-model (404) or permission (403) failures", async () => {
    const { NotFoundError, PermissionDeniedError } = await import("openai");
    createMock.mockRejectedValueOnce(
      new (NotFoundError as unknown as new (s: number, e: unknown, m: string) => Error)(404, {}, "no model"),
    );
    await expect(
      createChatCompletion({ model: "vendor/missing", messages: [{ role: "user", content: "u" }], maxOutputTokens: 10 }),
    ).rejects.toMatchObject({ info: { category: "not_found", retryable: false } });
    expect(createMock).toHaveBeenCalledTimes(1);

    createMock.mockReset();
    createMock.mockRejectedValueOnce(
      new (PermissionDeniedError as unknown as new (s: number, e: unknown, m: string) => Error)(403, {}, "forbidden"),
    );
    await expect(
      createChatCompletion({ model: "vendor/model-a", messages: [{ role: "user", content: "u" }], maxOutputTokens: 10 }),
    ).rejects.toMatchObject({ info: { category: "permission" } });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("retries transient server errors up to maxRetries then fails", async () => {
    const { InternalServerError } = await import("openai");
    const make = () =>
      new (InternalServerError as unknown as new (s: number, e: unknown, m: string) => Error)(500, {}, "boom");
    createMock.mockRejectedValueOnce(make()).mockRejectedValueOnce(make()).mockRejectedValueOnce(make());
    await expect(
      createChatCompletion({ model: "vendor/model-a", messages: [{ role: "user", content: "u" }], maxOutputTokens: 10 }),
    ).rejects.toMatchObject({ info: { category: "server" }, retryCount: 2 });
    // 1 initial + 2 retries
    expect(createMock).toHaveBeenCalledTimes(3);
  });

  it("recovers when a retry succeeds", async () => {
    const { InternalServerError } = await import("openai");
    const make = () =>
      new (InternalServerError as unknown as new (s: number, e: unknown, m: string) => Error)(503, {}, "busy");
    createMock.mockRejectedValueOnce(make()).mockResolvedValueOnce(completion());
    const result = await createChatCompletion({
      model: "vendor/model-a",
      messages: [{ role: "user", content: "u" }],
      maxOutputTokens: 10,
    });
    expect(result.retryCount).toBe(1);
    expect(createMock).toHaveBeenCalledTimes(2);
  });

  it("retries rate limits bounded and captures Retry-After", async () => {
    const { RateLimitError } = await import("openai");
    const make = () => new (RateLimitError as unknown as new (h: Headers) => Error)(new Headers({ "retry-after": "0" }));
    createMock.mockRejectedValueOnce(make()).mockRejectedValueOnce(make()).mockRejectedValueOnce(make());
    await expect(
      createChatCompletion({ model: "vendor/model-a", messages: [{ role: "user", content: "u" }], maxOutputTokens: 10 }),
    ).rejects.toMatchObject({ info: { category: "rate_limited" }, retryCount: 2 });
    expect(createMock).toHaveBeenCalledTimes(3);
  });

  it("handles timeouts as retryable errors", async () => {
    const { APIConnectionTimeoutError } = await import("openai");
    createMock.mockRejectedValue(new APIConnectionTimeoutError());
    await expect(
      createChatCompletion({ model: "vendor/model-a", messages: [{ role: "user", content: "u" }], maxOutputTokens: 10 }),
    ).rejects.toMatchObject({ info: { category: "timeout" }, retryCount: 2 });
    expect(createMock).toHaveBeenCalledTimes(3);
  });

  it("uses an explicit fallback model once after retryable failure and reports it", async () => {
    const { InternalServerError } = await import("openai");
    const make = () =>
      new (InternalServerError as unknown as new (s: number, e: unknown, m: string) => Error)(500, {}, "boom");
    createMock.mockRejectedValueOnce(make()).mockRejectedValueOnce(make()).mockRejectedValueOnce(make());
    createMock.mockResolvedValueOnce(completion({ model: "vendor/model-fallback" }));
    const result = await createChatCompletion({
      model: "vendor/model-a",
      fallbackModel: "vendor/model-fallback",
      messages: [{ role: "user", content: "u" }],
      maxOutputTokens: 10,
    });
    expect(result.fallbackUsed).toBe(true);
    expect(result.fallbackFromModel).toBe("vendor/model-a");
    expect(result.modelUsed).toBe("vendor/model-fallback");
    // 3 attempts on primary + 1 on fallback
    expect(createMock).toHaveBeenCalledTimes(4);
  });

  it("does not switch to the fallback on non-retryable errors", async () => {
    const { AuthenticationError } = await import("openai");
    createMock.mockRejectedValue(
      new (AuthenticationError as unknown as new (s: number, e: unknown, m: string) => Error)(401, {}, "bad key"),
    );
    await expect(
      createChatCompletion({
        model: "vendor/model-a",
        fallbackModel: "vendor/model-fallback",
        messages: [{ role: "user", content: "u" }],
        maxOutputTokens: 10,
      }),
    ).rejects.toMatchObject({ info: { category: "auth" }, fallbackUsed: false });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed responses (empty content) as invalid_response without retrying", async () => {
    createMock.mockResolvedValue(completion({ choices: [{ message: { content: "" }, finish_reason: "stop" }] }));
    await expect(
      createChatCompletion({ model: "vendor/model-a", messages: [{ role: "user", content: "u" }], maxOutputTokens: 10 }),
    ).rejects.toMatchObject({ info: { category: "invalid_response", retryable: false } });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("fails safely when the API key is missing without calling the provider", async () => {
    delete process.env.NEXROUTER_API_KEY;
    resetServerEnvCache();
    await expect(
      createChatCompletion({ model: "vendor/model-a", messages: [{ role: "user", content: "u" }], maxOutputTokens: 10 }),
    ).rejects.toMatchObject({ info: { category: "auth", code: "missing_api_key" } });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("records every provider attempt (retry + fallback) in order", async () => {
    const { InternalServerError } = await import("openai");
    const make = () =>
      new (InternalServerError as unknown as new (s: number, e: unknown, m: string) => Error)(500, {}, "boom");
    createMock
      .mockRejectedValueOnce(make())
      .mockRejectedValueOnce(make())
      .mockRejectedValueOnce(make())
      .mockResolvedValueOnce(completion({ model: "vendor/model-fallback" }));

    const result = await createChatCompletion({
      model: "vendor/model-a",
      fallbackModel: "vendor/model-fallback",
      messages: [{ role: "user", content: "u" }],
      maxOutputTokens: 10,
    });

    expect(result.attempts).toHaveLength(4);
    expect(result.attempts.map((a) => a.attemptIndex)).toEqual([0, 1, 2, 3]);
    expect(result.attempts.map((a) => a.model)).toEqual([
      "vendor/model-a",
      "vendor/model-a",
      "vendor/model-a",
      "vendor/model-fallback",
    ]);
    expect(result.attempts[0]).toMatchObject({ status: "error", errorCode: "server", fallbackUsed: false });
    expect(result.attempts[3]).toMatchObject({ status: "success", fallbackUsed: true, fallbackFromModel: "vendor/model-a" });
    // Usage is recorded only on the attempt that returned a response.
    expect(result.attempts[0]!.usage.inputTokens).toBeNull();
    expect(result.attempts[3]!.usage.inputTokens).toBe(10);
  });

  it("records usage on an invalid (empty-content) provider response", async () => {
    createMock.mockResolvedValue(
      completion({
        choices: [{ message: { content: "" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 12, completion_tokens: 0, total_tokens: 12 },
      }),
    );
    try {
      await createChatCompletion({ model: "vendor/model-a", messages: [{ role: "user", content: "u" }], maxOutputTokens: 10 });
      expect.unreachable("expected failure");
    } catch (error) {
      const e = error as { attempts: Array<{ status: string; usage: { inputTokens: number | null } }> };
      expect(e.attempts).toHaveLength(1);
      expect(e.attempts[0]!.status).toBe("invalid_output");
      expect(e.attempts[0]!.usage.inputTokens).toBe(12);
    }
  });

  it("does not start a retry or fallback once the overall deadline is exceeded", async () => {
    const { APIConnectionTimeoutError } = await import("openai");
    createMock.mockRejectedValue(new APIConnectionTimeoutError());
    const started = Date.now();
    await expect(
      createChatCompletion({
        model: "vendor/model-a",
        fallbackModel: "vendor/model-fallback",
        messages: [{ role: "user", content: "u" }],
        maxOutputTokens: 10,
        deadlineMs: 300,
      }),
    ).rejects.toMatchObject({ info: { code: "deadline_exceeded" } });
    // 2 retries with 500ms + 1000ms backoff would exceed the 300ms deadline,
    // so only the initial attempt runs.
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("aborts an attempt that hangs past the remaining deadline", async () => {
    createMock.mockImplementation(
      () => new Promise(() => {}), // never resolves
    );
    await expect(
      createChatCompletion({
        model: "vendor/model-a",
        messages: [{ role: "user", content: "u" }],
        maxOutputTokens: 10,
        timeoutMs: 100,
        deadlineMs: 200,
      }),
    ).rejects.toMatchObject({ info: { category: "timeout" } });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  // -------------------------------------------------------------------------
  // Phase A multi-account: account identity plumbing, legacy compatibility.
  // Failover is OFF: every attempt stays on the pinned account.
  // -------------------------------------------------------------------------
  describe("account identity (Phase A)", () => {
    const KEY_A = "test-account-a-key-not-real";
    const KEY_B = "test-account-b-key-not-real";

    it("legacy mode (no accountPlan, NEXROUTER_API_KEY) uses account 'default' and the legacy key", async () => {
      createMock.mockResolvedValue(completion());
      const result = await createChatCompletion({
        model: "vendor/model-a",
        messages: [{ role: "user", content: "u" }],
        maxOutputTokens: 10,
      });
      expect(result.accountId).toBe("default");
      expect(result.attempts[0]).toMatchObject({
        providerAccountId: "default",
        accountFailoverUsed: false,
        accountFailoverFrom: null,
      });
      expect(clientConstructorCalls).toHaveLength(1);
      expect(clientConstructorCalls[0]!.apiKey).toBe("test-key-not-real");
    });

    it("passes providerAccountId and failover metadata to the observer BEFORE the provider call", async () => {
      createMock.mockResolvedValue(completion());
      const events: string[] = [];
      const starts: Array<Record<string, unknown>> = [];
      const finishes: Array<Record<string, unknown>> = [];
      await createChatCompletion({
        model: "vendor/model-a",
        messages: [{ role: "user", content: "u" }],
        maxOutputTokens: 10,
        observer: {
          async onAttemptStart(info) {
            events.push("start");
            starts.push(info as unknown as Record<string, unknown>);
            return "attempt-1";
          },
          async onAttemptFinish(info) {
            events.push("finish");
            finishes.push(info as unknown as Record<string, unknown>);
          },
        },
      });
      expect(events).toEqual(["start", "finish"]);
      expect(starts[0]).toMatchObject({
        attemptIndex: 0,
        model: "vendor/model-a",
        providerAccountId: "default",
        accountFailoverUsed: false,
        accountFailoverFrom: null,
      });
      const record = finishes[0]!.record as Record<string, unknown>;
      expect(record.providerAccountId).toBe("default");
      expect(record.accountFailoverUsed).toBe(false);
      expect(record.accountFailoverFrom).toBeNull();
    });

    it("uses the pinned account's key and never another configured account's key", async () => {
      process.env.NEXROUTER_ACCOUNTS = JSON.stringify([
        { id: "primary", apiKey: KEY_A },
        { id: "backup", apiKey: KEY_B },
      ]);
      resetServerEnvCache();
      createMock.mockResolvedValue(completion());
      const result = await createChatCompletion({
        model: "vendor/model-a",
        messages: [{ role: "user", content: "u" }],
        maxOutputTokens: 10,
        accountPlan: { pinnedAccountId: "primary", candidates: ["primary"], failoverMax: 0 },
      });
      expect(result.accountId).toBe("primary");
      expect(result.attempts.every((a) => a.providerAccountId === "primary")).toBe(true);
      expect(clientConstructorCalls).toHaveLength(1);
      expect(clientConstructorCalls[0]!.apiKey).toBe(KEY_A);
      expect(clientConstructorCalls[0]!.apiKey).not.toBe(KEY_B);
    });

    it("rejects a pinned account id that is not configured (no provider call)", async () => {
      process.env.NEXROUTER_ACCOUNTS = JSON.stringify([{ id: "primary", apiKey: KEY_A }]);
      resetServerEnvCache();
      await expect(
        createChatCompletion({
          model: "vendor/model-a",
          messages: [{ role: "user", content: "u" }],
          maxOutputTokens: 10,
          accountPlan: { pinnedAccountId: "ghost", candidates: ["ghost"], failoverMax: 0 },
        }),
      ).rejects.toMatchObject({
        info: { category: "auth", code: "missing_api_key", retryable: false },
        accountId: "ghost",
      });
      expect(createMock).not.toHaveBeenCalled();
    });

    it("retry and model fallback stay on the pinned account (failoverMax = 0)", async () => {
      const { InternalServerError } = await import("openai");
      const make = () =>
        new (InternalServerError as unknown as new (s: number, e: unknown, m: string) => Error)(500, {}, "boom");
      process.env.NEXROUTER_ACCOUNTS = JSON.stringify([
        { id: "primary", apiKey: KEY_A },
        { id: "backup", apiKey: KEY_B },
      ]);
      resetServerEnvCache();
      createMock
        .mockRejectedValueOnce(make())
        .mockRejectedValueOnce(make())
        .mockRejectedValueOnce(make())
        .mockResolvedValueOnce(completion({ model: "vendor/model-fallback" }));

      const result = await createChatCompletion({
        model: "vendor/model-a",
        fallbackModel: "vendor/model-fallback",
        messages: [{ role: "user", content: "u" }],
        maxOutputTokens: 10,
        accountPlan: { pinnedAccountId: "primary", candidates: ["primary", "backup"], failoverMax: 0 },
      });
      expect(createMock).toHaveBeenCalledTimes(4);
      expect(result.accountId).toBe("primary");
      expect(result.attempts).toHaveLength(4);
      expect(result.attempts.every((a) => a.providerAccountId === "primary")).toBe(true);
      expect(result.attempts.every((a) => a.accountFailoverUsed === false)).toBe(true);
      // Only the pinned account's client was ever constructed.
      expect(clientConstructorCalls).toHaveLength(1);
      expect(clientConstructorCalls[0]!.apiKey).toBe(KEY_A);
    });

    it("401 does not fail over to another account (failover stays OFF in Phase A)", async () => {
      const { AuthenticationError } = await import("openai");
      process.env.NEXROUTER_ACCOUNTS = JSON.stringify([
        { id: "primary", apiKey: KEY_A },
        { id: "backup", apiKey: KEY_B },
      ]);
      resetServerEnvCache();
      createMock.mockRejectedValue(
        new (AuthenticationError as unknown as new (s: number, e: unknown, m: string) => Error)(401, {}, "bad key"),
      );
      await expect(
        createChatCompletion({
          model: "vendor/model-a",
          messages: [{ role: "user", content: "u" }],
          maxOutputTokens: 10,
          accountPlan: { pinnedAccountId: "primary", candidates: ["primary", "backup"], failoverMax: 1 },
        }),
      ).rejects.toMatchObject({
        info: { category: "auth" },
        accountId: "primary",
        retryCount: 0,
      });
      // One attempt only: no retry, no failover, no fallback model.
      expect(createMock).toHaveBeenCalledTimes(1);
      expect(clientConstructorCalls).toHaveLength(1);
      expect(clientConstructorCalls[0]!.apiKey).toBe(KEY_A);
    });

    it("timeout never fails over to another account", async () => {
      const { APIConnectionTimeoutError } = await import("openai");
      process.env.NEXROUTER_ACCOUNTS = JSON.stringify([
        { id: "primary", apiKey: KEY_A },
        { id: "backup", apiKey: KEY_B },
      ]);
      resetServerEnvCache();
      createMock.mockRejectedValue(new APIConnectionTimeoutError());
      await expect(
        createChatCompletion({
          model: "vendor/model-a",
          messages: [{ role: "user", content: "u" }],
          maxOutputTokens: 10,
          accountPlan: { pinnedAccountId: "primary", candidates: ["primary", "backup"], failoverMax: 1 },
        }),
      ).rejects.toMatchObject({ info: { category: "timeout" }, accountId: "primary" });
      expect(createMock).toHaveBeenCalledTimes(3); // 1 + 2 same-account retries
      expect(clientConstructorCalls).toHaveLength(1);
    });
  });
});
