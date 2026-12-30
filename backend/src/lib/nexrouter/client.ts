import "server-only";
import OpenAI from "openai";
import { getNexRouterConfig, getAiLimits, type AccountPlan } from "@/lib/nexrouter/config";
import { classifyProviderError, toAppError } from "@/lib/nexrouter/errors";
import { getModelCapabilities } from "@/lib/nexrouter/models";
import { normalizeTokenUsage, emptyUsage } from "@/lib/nexrouter/usage";
import type {
  ChatMessage,
  ModelCapabilities,
  ProviderAttemptRecord,
  RequestStatus,
  TokenUsage,
} from "@/lib/nexrouter/types";

/**
 * Centralized NexRouter client.
 *
 * The ONLY place in the application that talks to the LLM provider. Uses the
 * official OpenAI SDK against NexRouter's OpenAI-compatible Chat Completions
 * endpoint. Retries are performed explicitly (the SDK's own retry loop is
 * disabled) so retry counts, Retry-After handling and fallback usage are
 * accurately observable.
 *
 * Every provider attempt (initial, retried, fallback) is recorded in
 * `attempts` so the usage logger can write one row per potentially billable
 * attempt. The whole logical request is bounded by `deadlineMs` (default
 * AI_REQUEST_DEADLINE_MS); the quota reservation lease is derived from that
 * deadline, so an active request can never outlive its reservation.
 */

/** Observer for the durable attempt lifecycle (start before call, finish after). */
export interface AttemptObserver {
  /**
   * Called BEFORE the outbound provider request. Must persist the start row
   * and may return an opaque attempt id passed back to onAttemptFinish.
   */
  onAttemptStart(info: {
    attemptIndex: number;
    model: string;
    retryCount: number;
    fallbackUsed: boolean;
    fallbackFromModel: string | null;
    providerAccountId: string;
    accountFailoverUsed: boolean;
    accountFailoverFrom: string | null;
  }): Promise<string | void>;
  /** Called AFTER each attempt finishes, with its final record. */
  onAttemptFinish(info: {
    attemptIndex: number;
    model: string;
    record: ProviderAttemptRecord;
    attemptId: string | void;
  }): Promise<void>;
}

export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  maxOutputTokens: number;
  temperature?: number;
  /** Structured output mode; capability-gated by the model profile. */
  responseFormat?:
    | { type: "json_schema"; name: string; schema: Record<string, unknown>; strict?: boolean }
    | { type: "json_object" };
  /** Optional explicit fallback model used at most once on a retryable failure. */
  fallbackModel?: string | null;
  /** Override per-attempt timeout for tests. */
  timeoutMs?: number;
  /** Override overall deadline for tests. */
  deadlineMs?: number;
  /**
   * Account pinning plan for ONE logical request. When omitted, the client
   * falls back to the legacy "default" account (NEXROUTER_API_KEY). Phase A
   * always uses failoverMax = 0: every attempt (retry, model fallback) stays on
   * the pinned account.
   */
  accountPlan?: AccountPlan;
  /** Optional durable attempt-lifecycle observer. */
  observer?: AttemptObserver;
}

export interface ChatCompletionResult {
  content: string;
  modelUsed: string;
  usage: TokenUsage;
  providerRequestId: string | null;
  finishReason: string | null;
  retryCount: number;
  fallbackUsed: boolean;
  fallbackFromModel: string | null;
  /** Opaque id of the provider account that served the successful attempt. */
  accountId: string;
  /** Every provider attempt made, in order (including this successful one). */
  attempts: ProviderAttemptRecord[];
}

export class ProviderCallError extends Error {
  constructor(
    public readonly info: ReturnType<typeof classifyProviderError>,
    public readonly modelUsed: string,
    public readonly retryCount: number,
    public readonly fallbackUsed: boolean,
    public readonly fallbackFromModel: string | null,
    public readonly durationMs: number,
    public readonly usage: TokenUsage = emptyUsage(),
    public readonly attempts: ProviderAttemptRecord[] = [],
    /** Opaque id of the provider account that served the last attempt. */
    public readonly accountId: string = "default",
  ) {
    super(`NexRouter request failed: ${info.category}`);
    this.name = "ProviderCallError";
  }
}

export function getClient(apiKey: string, baseUrl: string, timeoutMs: number): OpenAI {
  return new OpenAI({
    apiKey,
    baseURL: baseUrl,
    timeout: timeoutMs,
    // Disable SDK-internal retries: retries are handled explicitly below so
    // every attempt is counted and logged. Respects Retry-After.
    maxRetries: 0,
  });
}

/** Build the Chat Completions payload, applying only supported parameters. */
export function buildChatPayload(
  request: ChatCompletionRequest,
  capabilities: ModelCapabilities,
): OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming {
  const payload: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
    model: request.model,
    messages: request.messages,
    [capabilities.maxTokensParam]: request.maxOutputTokens,
  };

  if (request.temperature !== undefined && capabilities.temperature) {
    payload.temperature = request.temperature;
  }

  if (request.responseFormat?.type === "json_schema" && capabilities.structuredOutputs) {
    payload.response_format = {
      type: "json_schema",
      json_schema: {
        name: request.responseFormat.name,
        schema: request.responseFormat.schema,
        strict: request.responseFormat.strict ?? true,
      },
    };
  } else if (
    request.responseFormat &&
    (request.responseFormat.type === "json_object" ||
      request.responseFormat.type === "json_schema") &&
    capabilities.jsonMode
  ) {
    payload.response_format = { type: "json_object" };
  }

  return payload;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffMs(attempt: number, retryAfterSeconds: number | null): number {
  if (retryAfterSeconds !== null) {
    // Respect Retry-After, capped to avoid unbounded waits.
    return Math.min(retryAfterSeconds * 1000, 30_000);
  }
  return Math.min(500 * 2 ** attempt, 8_000);
}

function statusForCategory(
  category: ReturnType<typeof classifyProviderError>["category"],
): RequestStatus {
  if (category === "timeout") return "timeout";
  if (category === "rate_limited") return "rate_limited";
  if (category === "invalid_response") return "invalid_output";
  return "error";
}

class DeadlineAbortError extends Error {
  constructor() {
    super("Overall AI request deadline exceeded");
    this.name = "DeadlineAbortError";
  }
}

/** Race a promise against a deadline timer, aborting the request via signal. */
async function withDeadline<T>(
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  onTimeout: () => Error,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(onTimeout());
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Perform one Chat Completions logical request with bounded retries.
 *
 * Retry policy:
 * - Never retry auth (401), permission (403), not-found (404) or bad-request
 *   (400/422) failures.
 * - Retry transient network errors, timeouts, 429 and 5xx at most maxRetries
 *   times, with backoff; honour Retry-After for 429.
 * - If an explicit fallbackModel is configured and the primary model fails
 *   with a retryable error, the fallback is attempted once (no loop).
 * - The entire logical request (attempts + waits + fallback) is bounded by
 *   `deadlineMs`; once the deadline is reached no further attempt is started.
 * - Every attempt made is recorded in the returned `attempts` list (or on the
 *   thrown ProviderCallError).
 */
export async function createChatCompletion(
  request: ChatCompletionRequest,
): Promise<ChatCompletionResult> {
  const config = getNexRouterConfig();
  const limits = getAiLimits();
  const attempts: ProviderAttemptRecord[] = [];

  // Resolve the pinned account for this logical request. When no plan is
  // supplied (direct callers, live tests), fall back to the legacy single
  // account ("default" from NEXROUTER_API_KEY, or the first enabled account).
  // Phase A: account failover is OFF — every attempt stays on this account.
  const pinnedAccountId = request.accountPlan?.pinnedAccountId ?? config.accounts[0]?.id ?? "default";
  const account = config.accounts.find((a) => a.id === pinnedAccountId);
  if (!account) {
    throw new ProviderCallError(
      {
        category: "auth",
        status: undefined,
        retryAfterSeconds: null,
        providerRequestId: null,
        retryable: false,
        code: "missing_api_key",
      },
      request.model,
      0,
      false,
      null,
      0,
      emptyUsage(),
      attempts,
      pinnedAccountId,
    );
  }

  const timeoutMs = request.timeoutMs ?? config.timeoutMs;
  const deadlineMs = request.deadlineMs ?? limits.requestDeadlineMs;
  const client = getClient(account.apiKey, config.baseUrl, timeoutMs);
  const startedAt = Date.now();
  const deadlineAt = startedAt + deadlineMs;
  const providerAccountId = account.id;

  let currentModel = request.model;
  let retryCount = 0;
  let fallbackUsed = false;
  let fallbackFromModel: string | null = null;
  let attemptIndex = 0;

  const remainingMs = (): number => deadlineAt - Date.now();

  const deadlineInfo = (): ReturnType<typeof classifyProviderError> => ({
    category: "timeout",
    status: undefined,
    retryAfterSeconds: null,
    providerRequestId: null,
    retryable: true,
    code: "deadline_exceeded",
  });

  const attemptOnce = async (
    model: string,
  ): Promise<ChatCompletionResult | ProviderCallError> => {
    const attemptStartedAt = Date.now();
    const attemptTimeout = Math.min(timeoutMs, Math.max(1, remainingMs()));
    const capabilities = getModelCapabilities(model);
    const payload = buildChatPayload({ ...request, model }, capabilities);
    const currentAttemptIndex = attemptIndex++;

    // Persist the attempt-start row BEFORE the paid provider call. If this
    // throws, the provider is never called.
    let attemptId: string | void = undefined;
    if (request.observer) {
      attemptId = await request.observer.onAttemptStart({
        attemptIndex: currentAttemptIndex,
        model,
        retryCount,
        fallbackUsed,
        fallbackFromModel,
        providerAccountId,
        accountFailoverUsed: false,
        accountFailoverFrom: null,
      });
    }

    const recordAttempt = async (partial: {
      status: RequestStatus;
      usage: TokenUsage;
      providerRequestId: string | null;
      errorCode: string | null;
      finishReason: string | null;
    }): Promise<void> => {
      const record: ProviderAttemptRecord = {
        attemptIndex: currentAttemptIndex,
        model,
        status: partial.status,
        usage: partial.usage,
        providerRequestId: partial.providerRequestId,
        durationMs: Date.now() - attemptStartedAt,
        retryCount,
        fallbackUsed,
        fallbackFromModel,
        errorCode: partial.errorCode,
        finishReason: partial.finishReason,
        providerAccountId,
        accountFailoverUsed: false,
        accountFailoverFrom: null,
      };
      attempts.push(record);
      if (request.observer) {
        // Finalization must never mask the provider outcome.
        try {
          await request.observer.onAttemptFinish({
            attemptIndex: currentAttemptIndex,
            model,
            record,
            attemptId,
          });
        } catch {
          // observer logs internally; ignore here
        }
      }
    };

    try {
      const completion = await withDeadline(
        (signal) =>
          client.chat.completions.create(payload, {
            timeout: attemptTimeout,
            maxRetries: 0,
            signal,
          }),
        attemptTimeout,
        () => new DeadlineAbortError(),
      );

      const choice = completion.choices?.[0];
      const content = choice?.message?.content;
      const usage = normalizeTokenUsage(completion.usage);

      if (typeof content !== "string" || content.length === 0) {
        // The provider returned usage even though the content was unusable.
        await recordAttempt({
          status: "invalid_output",
          usage,
          providerRequestId: completion.id ?? null,
          errorCode: "empty_content",
          finishReason: choice?.finish_reason ?? null,
        });
        const info = {
          category: "invalid_response" as const,
          status: undefined,
          retryAfterSeconds: null,
          providerRequestId: completion.id ?? null,
          retryable: false,
          code: "empty_content",
        };
        return new ProviderCallError(
          info,
          model,
          retryCount,
          fallbackUsed,
          fallbackFromModel,
          Date.now() - startedAt,
          usage,
          attempts,
          providerAccountId,
        );
      }

      await recordAttempt({
        status: "success",
        usage,
        providerRequestId: completion.id ?? null,
        errorCode: null,
        finishReason: choice?.finish_reason ?? null,
      });

      return {
        content,
        modelUsed: completion.model ?? model,
        usage,
        providerRequestId: completion.id ?? null,
        finishReason: choice?.finish_reason ?? null,
        retryCount,
        fallbackUsed,
        fallbackFromModel,
        accountId: providerAccountId,
        attempts,
      };
    } catch (error) {
      const info =
        error instanceof DeadlineAbortError ? deadlineInfo() : classifyProviderError(error);
      await recordAttempt({
        status: statusForCategory(info.category),
        usage: emptyUsage(),
        providerRequestId: info.providerRequestId,
        errorCode: info.category,
        finishReason: null,
      });
      return new ProviderCallError(
        info,
        model,
        retryCount,
        fallbackUsed,
        fallbackFromModel,
        Date.now() - startedAt,
        emptyUsage(),
        attempts,
        providerAccountId,
      );
    }
  };

  const maxRetries = config.maxRetries;

  for (;;) {
    if (remainingMs() <= 0) {
      throw new ProviderCallError(
        deadlineInfo(),
        currentModel,
        retryCount,
        fallbackUsed,
        fallbackFromModel,
        Date.now() - startedAt,
        emptyUsage(),
        attempts,
        providerAccountId,
      );
    }

    const outcome = await attemptOnce(currentModel);
    if (!(outcome instanceof ProviderCallError)) {
      return outcome;
    }

    if (!outcome.info.retryable) {
      throw outcome;
    }

    if (retryCount < maxRetries) {
      const wait = backoffMs(retryCount, outcome.info.retryAfterSeconds);
      if (wait >= remainingMs()) {
        // Waiting would exceed the overall deadline; stop rather than exceed it.
        throw new ProviderCallError(
          deadlineInfo(),
          currentModel,
          retryCount,
          fallbackUsed,
          fallbackFromModel,
          Date.now() - startedAt,
          emptyUsage(),
          attempts,
          providerAccountId,
        );
      }
      retryCount += 1;
      await sleep(wait);
      continue;
    }

    // Retries exhausted on the primary model: try the explicit fallback once.
    if (
      request.fallbackModel &&
      !fallbackUsed &&
      request.fallbackModel !== currentModel
    ) {
      if (remainingMs() <= 0) {
        throw new ProviderCallError(
          deadlineInfo(),
          currentModel,
          retryCount,
          fallbackUsed,
          fallbackFromModel,
          Date.now() - startedAt,
          emptyUsage(),
          attempts,
          providerAccountId,
        );
      }
      fallbackFromModel = currentModel;
      currentModel = request.fallbackModel;
      fallbackUsed = true;
      continue;
    }

    throw new ProviderCallError(
      outcome.info,
      currentModel,
      retryCount,
      fallbackUsed,
      fallbackFromModel,
      Date.now() - startedAt,
      emptyUsage(),
      attempts,
      providerAccountId,
    );
  }
}

export { toAppError };
