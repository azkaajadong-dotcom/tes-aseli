import "server-only";
import { z } from "zod";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/security/logger";
import {
  createChatCompletion,
  ProviderCallError,
  type AttemptObserver,
  type ChatCompletionResult,
} from "@/lib/nexrouter/client";
import { toAppError } from "@/lib/nexrouter/errors";
import { resolveModelForTask, type ResolvedModel } from "@/lib/nexrouter/models";
import { estimateCost } from "@/lib/nexrouter/pricing";
import { runProviderPreflight } from "@/lib/nexrouter/preflight";
import { getAiLimits, getNexRouterConfig, type AccountPlan, type AiTask } from "@/lib/nexrouter/config";
import type { ProviderAttemptRecord, RequestStatus, TokenUsage } from "@/lib/nexrouter/types";
import { startAttempt, finalizeAttempt } from "@/services/ai-usage.service";
import { consumeQuota, completeQuota } from "@/services/ai-quota.service";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  hashRequestPayload,
} from "@/services/ai-idempotency.service";
import { buildUntrustedUserMessage } from "@/lib/nexrouter/prompt-safety";
import type { PromptDefinition } from "@/prompts/types";

/**
 * Shared AI request service — the single entry point application services use
 * to talk to the model. Handles model routing, preflight, monetary budget
 * reservation, prompt assembly, structured output validation (with at most one
 * controlled correction attempt), durable per-attempt usage accounting,
 * optional idempotency and safe error mapping.
 *
 * Request lifecycle (Phase 4A.6):
 *  1. Input size + model resolution.
 *  2. Idempotency guard (optional key).
 *  3. Provider preflight: API key, admin/logging client, model capabilities,
 *     known pricing, conservative worst-case cost reservation estimate.
 *  4. Atomic quota + budget reservation (request count, concurrency and
 *     estimated-cost budget; rolling 24h) via consume_ai_quota.
 *  5. For each provider attempt: insert a 'started' ai_usage_logs row BEFORE
 *     the outbound call, finalize it in place afterwards with status, tokens,
 *     provider request id, duration, retry/fallback metadata and cost.
 *  6. Reconcile: settle the budget reservation with the sum of actual
 *     estimated attempt costs when every attempt's usage is known; otherwise
 *     keep the reservation counted at its reserved (worst-case) amount.
 */

export interface AiActor {
  userId: string;
  projectId: string | null;
}

export interface GenerateTextInput {
  task: AiTask;
  system: string;
  user: string;
  maxOutputTokens?: number;
  temperature?: number;
  actor: AiActor;
  promptId: string;
  promptVersion: string;
  /** Optional prompt-specific temperature (PromptDefinition.temperature). */
  promptTemperature?: number;
  /** Optional idempotency key scoped to (user, project, task). */
  idempotencyKey?: string;
}

export interface GenerateTextResult {
  text: string;
  modelId: string;
  usage: TokenUsage;
}

export interface GenerateStructuredInput<TSchema extends z.ZodType> {
  task: AiTask;
  prompt: PromptDefinition<TSchema>;
  /** Already-assembled user content (untrusted data wrapped by caller). */
  userContent: string;
  actor: AiActor;
  maxOutputTokens?: number;
  /** Allow at most one controlled correction attempt on invalid JSON/schema. */
  allowCorrectionRetry?: boolean;
  /** Optional idempotency key scoped to (user, project, task). */
  idempotencyKey?: string;
}

export interface GenerateStructuredResult<T> {
  data: T;
  modelId: string;
  usage: TokenUsage;
  corrected: boolean;
  /** Request group shared by every provider attempt row in ai_usage_logs. */
  requestGroupId: string;
  /** Citations that referenced sources outside the authorized context (removed). */
  rejectedCitations?: number;
}

/** Extra input characters a correction invocation may add (previous response + errors). */
const CORRECTION_OVERHEAD_CHARS = 8500;

function buildJsonSchema(prompt: PromptDefinition<z.ZodType>): Record<string, unknown> {
  // z.toJSONSchema returns a JSON Schema; remove $schema for strict mode compat.
  const schema = z.toJSONSchema(prompt.schema) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
}

interface CostAccumulator {
  sum: number;
  /** True while every attempt's estimated cost is known. */
  complete: boolean;
}

interface BufferedAttempt {
  attemptId: string | void;
  model: string;
  record: ProviderAttemptRecord;
}

interface ObserverContext {
  actor: AiActor;
  task: AiTask;
  tier: ResolvedModel["tier"];
  promptId: string;
  promptVersion: string;
  requestGroupId: string;
  startIndex: number;
}

/**
 * Resolve the account pinning plan for ONE logical request. Called once per
 * logical request, after preflight and before the quota reservation, inside
 * the idempotency-guarded run() so a replayed idempotent request never calls
 * this. Phase A: account failover is OFF — the first enabled account is pinned
 * and the failover budget is 0. No account state table is read.
 */
function resolveAccountPlan(): AccountPlan {
  const config = getNexRouterConfig();
  const pinned = config.accounts[0];
  if (!pinned) {
    throw new AppError("AI_UNAVAILABLE", "AI provider is not configured");
  }
  return {
    pinnedAccountId: pinned.id,
    candidates: [pinned.id],
    failoverMax: 0,
  };
}

/**
 * Create a client observer that persists the attempt-start row before the
 * provider call and buffers the finished record for finalization by the
 * service (so schema-validation status overrides can be applied).
 */
function makeObserver(ctx: ObserverContext): {
  observer: AttemptObserver;
  buffered: BufferedAttempt[];
} {
  const buffered: BufferedAttempt[] = [];
  const observer: AttemptObserver = {
    async onAttemptStart(info) {
      return startAttempt({
        requestGroupId: ctx.requestGroupId,
        attemptIndex: ctx.startIndex + info.attemptIndex,
        userId: ctx.actor.userId,
        projectId: ctx.actor.projectId,
        featureName: ctx.task,
        taskTier: ctx.tier,
        promptId: ctx.promptId,
        promptVersion: ctx.promptVersion,
        modelId: info.model,
        retryCount: info.retryCount,
        fallbackUsed: info.fallbackUsed,
        fallbackFromModel: info.fallbackFromModel,
        // Defensive defaults keep mocked observers (which may omit account
        // fields) writing a valid opaque label.
        providerAccountId: info.providerAccountId ?? "default",
        accountFailoverUsed: info.accountFailoverUsed ?? false,
        accountFailoverFrom: info.accountFailoverFrom ?? null,
      });
    },
    async onAttemptFinish(info) {
      buffered.push({
        attemptId: info.attemptId,
        model: info.model,
        record: info.record,
      });
    },
  };
  return { observer, buffered };
}

/**
 * Finalize buffered attempts in place and accumulate their estimated cost.
 * `overrides` apply to the last attempt (e.g. invalid_output after schema
 * validation). Attempts whose usage/pricing is unknown contribute no cost and
 * mark the accumulator incomplete so the reservation is not released.
 */
async function finalizeBufferedAttempts(
  buffered: BufferedAttempt[],
  cost: CostAccumulator,
  overrides?: { lastStatus?: RequestStatus; lastErrorCode?: string },
): Promise<void> {
  for (let i = 0; i < buffered.length; i += 1) {
    const entry = buffered[i]!;
    if (!entry.attemptId) continue;
    const isLast = i === buffered.length - 1;
    const status =
      isLast && overrides?.lastStatus ? overrides.lastStatus : entry.record.status;
    const errorCode =
      isLast && overrides?.lastErrorCode !== undefined
        ? overrides.lastErrorCode
        : entry.record.errorCode;

    const estimate = estimateCost({
      modelId: entry.model,
      inputTokens: entry.record.usage.inputTokens,
      outputTokens: entry.record.usage.outputTokens,
      cachedInputTokens: entry.record.usage.cachedInputTokens,
    });
    if (estimate.estimatedCost !== null) {
      cost.sum += estimate.estimatedCost;
    } else {
      cost.complete = false;
    }

    await finalizeAttempt(entry.attemptId, {
      modelId: entry.model,
      status,
      providerRequestId: entry.record.providerRequestId,
      usage: entry.record.usage,
      durationMs: entry.record.durationMs,
      retryCount: entry.record.retryCount,
      fallbackUsed: entry.record.fallbackUsed,
      fallbackFromModel: entry.record.fallbackFromModel,
      errorCode,
    });
  }
}

interface ProviderOutcome {
  completion: ChatCompletionResult | null;
  error: ProviderCallError | null;
  attempts: ProviderAttemptRecord[];
  resolved: ResolvedModel;
  /** Account id that produced the outcome (or served the last attempt). */
  accountId: string;
}

async function invokeProvider(input: {
  task: AiTask;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  maxOutputTokens: number;
  temperature: number;
  responseFormat?:
    | { type: "json_schema"; name: string; schema: Record<string, unknown>; strict?: boolean }
    | { type: "json_object" };
  observer: AttemptObserver;
  accountPlan: AccountPlan;
}): Promise<ProviderOutcome> {
  const resolved = resolveModelForTask(input.task);
  try {
    const completion = await createChatCompletion({
      model: resolved.modelId,
      messages: input.messages,
      maxOutputTokens: input.maxOutputTokens,
      temperature: input.temperature,
      responseFormat: input.responseFormat,
      fallbackModel: resolved.fallbackModel,
      observer: input.observer,
      accountPlan: input.accountPlan,
    });
    return {
      completion,
      error: null,
      attempts: completion.attempts,
      resolved,
      accountId: completion.accountId ?? input.accountPlan.pinnedAccountId,
    };
  } catch (error) {
    if (error instanceof ProviderCallError) {
      return {
        completion: null,
        error,
        attempts: error.attempts,
        resolved,
        accountId: error.accountId ?? input.accountPlan.pinnedAccountId,
      };
    }
    throw error;
  }
}

function checkInputSize(content: string): void {
  const limits = getAiLimits();
  if (content.length > limits.maxInputChars) {
    throw new AppError(
      "VALIDATION_ERROR",
      "AI request input exceeds the maximum allowed size",
      { details: [{ path: "input", message: "Input is too large" }] },
    );
  }
}

/**
 * Reserve request-count + monetary budget atomically, run the operation, then
 * settle the reservation with the reconciled estimated cost.
 */
async function withQuota<T>(
  supabase: AppSupabaseClient,
  actor: AiActor,
  feature: AiTask,
  reservedCostUsd: number,
  run: () => Promise<T>,
  settle: () => number | null,
): Promise<T> {
  const reservation = await consumeQuota(supabase, {
    userId: actor.userId,
    projectId: actor.projectId,
    featureName: feature,
    reservedCostUsd,
  });
  if (!reservation.allowed) {
    const message =
      reservation.reason === "user_budget_exceeded" ||
      reservation.reason === "project_budget_exceeded"
        ? "AI spending budget reached. Please try again later."
        : "AI request limit reached. Please try again later.";
    throw new AppError("RATE_LIMITED", message, {
      cause: { quota: reservation.reason },
    });
  }
  try {
    const result = await run();
    await completeQuota(supabase, reservation.reservationId!, "completed", settle());
    return result;
  } catch (error) {
    await completeQuota(supabase, reservation.reservationId!, "failed", settle());
    throw error;
  }
}

function settledCostFrom(cost: CostAccumulator): number | null {
  if (!cost.complete) return null;
  return Math.round(cost.sum * 1_000_000) / 1_000_000;
}

/**
 * Run an AI operation under an optional idempotency key. When a key is
 * supplied the operation is guarded by the database-backed idempotency record
 * so a duplicate request never triggers another paid provider call and never
 * consumes quota again.
 */
async function withIdempotency<T>(
  supabase: AppSupabaseClient,
  input: {
    idempotencyKey?: string;
    actor: AiActor;
    scope: string;
    payload: unknown;
  },
  run: () => Promise<T>,
): Promise<T> {
  if (!input.idempotencyKey) {
    return run();
  }
  const limits = getAiLimits();
  const requestHash = hashRequestPayload({
    scope: input.scope,
    projectId: input.actor.projectId,
    payload: input.payload,
  });

  const begin = await beginIdempotentRequest(supabase, {
    userId: input.actor.userId,
    projectId: input.actor.projectId,
    scope: input.scope,
    key: input.idempotencyKey,
    requestHash,
    leaseSeconds: limits.reservationLeaseSeconds,
  });

  if (begin.state === "completed") {
    return begin.response as T;
  }
  if (begin.state === "in_progress") {
    throw new AppError("CONFLICT", "An identical AI request is already in progress");
  }
  if (begin.state === "conflict") {
    throw new AppError("CONFLICT", "Idempotency key was already used with a different request");
  }

  try {
    const result = await run();
    await finishIdempotentRequest(supabase, begin.recordId, {
      status: "completed",
      response: result,
      retentionSeconds: limits.idempotencyTtlSeconds,
    });
    return result;
  } catch (error) {
    const errorCode =
      error instanceof AppError ? error.code : "INTERNAL_ERROR";
    await finishIdempotentRequest(supabase, begin.recordId, {
      status: "failed",
      errorCode,
      retentionSeconds: limits.idempotencyTtlSeconds,
    });
    throw error;
  }
}

/** Plain text completion (no structured output). */
export async function generateText(
  supabase: AppSupabaseClient,
  input: GenerateTextInput,
): Promise<GenerateTextResult> {
  const limits = getAiLimits();
  const inputText = input.system + input.user;
  checkInputSize(inputText);
  const resolved = resolveModelForTask(input.task);
  const maxOutputTokens = Math.min(
    input.maxOutputTokens ?? limits.maxOutputTokens[resolved.tier],
    limits.maxOutputTokens[resolved.tier],
  );

  return withIdempotency(
    supabase,
    {
      idempotencyKey: input.idempotencyKey,
      actor: input.actor,
      scope: `text:${input.task}:${input.promptId}`,
      payload: { system: input.system, user: input.user, maxOutputTokens, temperature: input.temperature },
    },
    async () => {
      // Preflight before any budget reservation or provider call.
      const preflight = runProviderPreflight({
        resolved,
        inputText,
        maxOutputTokens,
        requiresJson: false,
        invocations: 1,
      });

      const cost: CostAccumulator = { sum: 0, complete: true };
      // Resolve the account pin ONCE per logical request (after preflight,
      // before the quota reservation). Phase A: failoverMax = 0.
      const accountPlan = resolveAccountPlan();

      return withQuota(
        supabase,
        input.actor,
        input.task,
        preflight.reservedCostUsd,
        async () => {
          const requestGroupId = crypto.randomUUID();
          const { observer, buffered } = makeObserver({
            actor: input.actor,
            task: input.task,
            tier: resolved.tier,
            promptId: input.promptId,
            promptVersion: input.promptVersion,
            requestGroupId,
            startIndex: 0,
          });

          let outcome: ProviderOutcome;
          try {
            outcome = await invokeProvider({
              task: input.task,
              messages: [
                { role: "system", content: input.system },
                { role: "user", content: input.user },
              ],
              maxOutputTokens,
              temperature: input.promptTemperature ?? input.temperature ?? 0.2,
              observer,
              accountPlan,
            });
          } catch (invokeError) {
            // Unexpected failure (e.g. attempt-start persistence failed after an
            // earlier attempt finished): finalize already-buffered attempts as
            // failed, then rethrow. Unknown outcomes keep the reservation.
            await finalizeBufferedAttempts(buffered, cost, {
              lastStatus: "error",
              lastErrorCode: "internal_error",
            });
            throw invokeError;
          }

          await finalizeBufferedAttempts(buffered, cost);

          if (outcome.error) throw toAppError(outcome.error.info);
          const completion = outcome.completion!;
          return { text: completion.content, modelId: completion.modelUsed, usage: completion.usage };
        },
        () => settledCostFrom(cost),
      );
    },
  );
}

/**
 * Structured completion validated against the prompt's Zod schema.
 *
 * JSON handling:
 * 1. Request structured outputs when the model profile supports it, else JSON
 *    object mode, else plain text expecting JSON.
 * 2. Parse + validate with Zod.
 * 3. On invalid JSON/schema, make at most one controlled correction attempt
 *    that includes the validation errors; if that still fails, throw
 *    AI_INVALID_OUTPUT — never fabricate valid data.
 */
export async function generateStructured<TSchema extends z.ZodType>(
  supabase: AppSupabaseClient,
  input: GenerateStructuredInput<TSchema>,
): Promise<GenerateStructuredResult<z.infer<TSchema>>> {
  const limits = getAiLimits();
  const { prompt } = input;
  const inputText = prompt.system + input.userContent;
  checkInputSize(inputText);
  const resolved = resolveModelForTask(input.task);
  const maxOutputTokens = Math.min(
    input.maxOutputTokens ?? limits.maxOutputTokens[resolved.tier],
    limits.maxOutputTokens[resolved.tier],
  );
  const allowCorrection = input.allowCorrectionRetry ?? true;
  const jsonSchema = buildJsonSchema(prompt);

  return withIdempotency(
    supabase,
    {
      idempotencyKey: input.idempotencyKey,
      actor: input.actor,
      scope: `structured:${input.task}:${prompt.id}`,
      payload: {
        promptId: prompt.id,
        promptVersion: prompt.version,
        userContent: input.userContent,
        maxOutputTokens,
        allowCorrection,
      },
    },
    async () => {
      // Preflight before any budget reservation or provider call.
      const preflight = runProviderPreflight({
        resolved,
        // Include the correction-invocation overhead (previous response + errors).
        inputText: allowCorrection
          ? inputText + "x".repeat(CORRECTION_OVERHEAD_CHARS)
          : inputText,
        maxOutputTokens,
        requiresJson: true,
        invocations: allowCorrection ? 2 : 1,
      });

      const cost: CostAccumulator = { sum: 0, complete: true };
      // Resolve the account pin ONCE per logical request (after preflight,
      // before the quota reservation). Phase A: failoverMax = 0.
      const accountPlan = resolveAccountPlan();

      return withQuota(
        supabase,
        input.actor,
        input.task,
        preflight.reservedCostUsd,
        async () => {
          const requestGroupId = crypto.randomUUID();
          const responseFormat = {
            type: "json_schema" as const,
            name: prompt.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60),
            schema: jsonSchema,
            strict: true,
          };

          const first = makeObserver({
            actor: input.actor,
            task: input.task,
            tier: resolved.tier,
            promptId: prompt.id,
            promptVersion: prompt.version,
            requestGroupId,
            startIndex: 0,
          });

          let firstOutcome: ProviderOutcome;
          try {
            firstOutcome = await invokeProvider({
              task: input.task,
              messages: [
                { role: "system", content: prompt.system },
                { role: "user", content: input.userContent },
              ],
              maxOutputTokens,
              temperature: prompt.temperature,
              responseFormat,
              observer: first.observer,
              accountPlan,
            });
          } catch (invokeError) {
            await finalizeBufferedAttempts(first.buffered, cost, {
              lastStatus: "error",
              lastErrorCode: "internal_error",
            });
            throw invokeError;
          }

          const firstCompletion = firstOutcome.completion;
          const firstParsed =
            firstCompletion !== null
              ? parseAndValidate(prompt.schema, firstCompletion.content)
              : null;
          const firstFailure = firstParsed && !firstParsed.ok ? firstParsed : null;
          const firstTruncated =
            firstCompletion !== null &&
            firstFailure !== null &&
            isTruncatedCompletion(firstCompletion, maxOutputTokens, firstFailure.reason);

          if (!firstParsed || !firstParsed.ok) {
            await finalizeBufferedAttempts(first.buffered, cost, {
              lastStatus: firstOutcome.error ? undefined : "invalid_output",
              lastErrorCode: firstOutcome.error
                ? undefined
                : firstTruncated
                  ? "output_truncated"
                  : "schema_validation",
            });
            if (firstOutcome.error) throw toAppError(firstOutcome.error.info);

            // A response cut off by the output-token limit cannot be repaired
            // by re-sending the same schema at the same cap (the correction
            // prompt is even larger) — skip the paid correction retry.
            if (firstTruncated) {
              logger.warn(
                "AI structured output truncated at the output-token limit; skipping correction retry",
                {
                  feature: input.task,
                  promptId: prompt.id,
                  promptVersion: prompt.version,
                  finishReason: firstCompletion?.finishReason ?? null,
                  outputUsed: firstCompletion?.usage.outputTokens ?? null,
                  outputBudget: maxOutputTokens,
                  responseMode: preflight.capabilities.structuredOutputs
                    ? "json_schema"
                    : "json_object",
                  failureReason: firstFailure?.reason ?? "unknown",
                  errorSummary: firstFailure?.error ?? "unknown",
                },
              );
              throw new AppError("AI_INVALID_OUTPUT", "AI response did not match the expected format");
            }
          } else {
            await finalizeBufferedAttempts(first.buffered, cost);
            return {
              data: firstParsed.data,
              modelId: firstCompletion!.modelUsed,
              usage: firstCompletion!.usage,
              corrected: false,
              requestGroupId,
            };
          }

          if (!allowCorrection) {
            logger.warn("AI structured output failed validation", {
              feature: input.task,
              promptId: prompt.id,
              promptVersion: prompt.version,
              finishReason: firstCompletion?.finishReason ?? null,
              outputUsed: firstCompletion?.usage.outputTokens ?? null,
              outputBudget: maxOutputTokens,
              responseMode: preflight.capabilities.structuredOutputs
                ? "json_schema"
                : "json_object",
              failureReason: firstFailure?.reason ?? "unknown",
              errorSummary: firstFailure?.error ?? "unknown",
            });
            throw new AppError("AI_INVALID_OUTPUT", "AI response did not match the expected format");
          }

          // One controlled correction attempt with the validation error summary.
          const correctionUser = [
            "Your previous response was not valid for the required JSON schema.",
            "Validation errors:",
            firstFailure?.error ?? "unknown",
            "",
            "Return ONLY a corrected JSON object that satisfies the schema. Do not add commentary.",
          ].join("\n");

          const second = makeObserver({
            actor: input.actor,
            task: input.task,
            tier: resolved.tier,
            promptId: prompt.id,
            promptVersion: prompt.version,
            requestGroupId,
            startIndex: firstOutcome.attempts.length,
          });

          // Correction is pinned to the account that served the first
          // invocation's successful response and MUST NOT fail over (no hidden
          // account rotation during correction).
          const correctionPlan: AccountPlan = {
            pinnedAccountId: firstOutcome.accountId,
            candidates: [firstOutcome.accountId],
            failoverMax: 0,
          };

          let secondOutcome: ProviderOutcome;
          try {
            secondOutcome = await invokeProvider({
              task: input.task,
              messages: [
                { role: "system", content: prompt.system },
                { role: "user", content: input.userContent },
                { role: "assistant", content: (firstOutcome.completion?.content ?? "").slice(0, 8000) },
                { role: "user", content: correctionUser },
              ],
              maxOutputTokens,
              temperature: 0,
              responseFormat,
              observer: second.observer,
              accountPlan: correctionPlan,
            });
          } catch (invokeError) {
            await finalizeBufferedAttempts(second.buffered, cost, {
              lastStatus: "error",
              lastErrorCode: "internal_error",
            });
            throw invokeError;
          }

          const secondCompletion = secondOutcome.completion;
          const secondParsed =
            secondCompletion !== null
              ? parseAndValidate(prompt.schema, secondCompletion.content)
              : null;
          const secondFailure = secondParsed && !secondParsed.ok ? secondParsed : null;
          const secondTruncated =
            secondCompletion !== null &&
            secondFailure !== null &&
            isTruncatedCompletion(secondCompletion, maxOutputTokens, secondFailure.reason);

          if (!secondParsed || !secondParsed.ok) {
            await finalizeBufferedAttempts(second.buffered, cost, {
              lastStatus: secondOutcome.error ? undefined : "invalid_output",
              lastErrorCode: secondOutcome.error
                ? undefined
                : secondTruncated
                  ? "output_truncated"
                  : "schema_validation",
            });
            if (secondOutcome.error) throw toAppError(secondOutcome.error.info);
            logger.warn("AI structured output failed validation after correction", {
              feature: input.task,
              promptId: prompt.id,
              promptVersion: prompt.version,
              finishReason: secondCompletion?.finishReason ?? null,
              outputUsed: secondCompletion?.usage.outputTokens ?? null,
              outputBudget: maxOutputTokens,
              responseMode: preflight.capabilities.structuredOutputs
                ? "json_schema"
                : "json_object",
              failureReason: secondFailure?.reason ?? "unknown",
              errorSummary: secondFailure?.error ?? "unknown",
            });
            throw new AppError("AI_INVALID_OUTPUT", "AI response did not match the expected format");
          }

          await finalizeBufferedAttempts(second.buffered, cost);
          return {
            data: secondParsed.data,
            modelId: secondOutcome.completion!.modelUsed,
            usage: secondOutcome.completion!.usage,
            corrected: true,
            requestGroupId,
          };
        },
        () => settledCostFrom(cost),
      );
    },
  );
}

type StructuredParseFailureReason = "invalid_json" | "schema_validation";

function parseAndValidate<S extends z.ZodType>(
  schema: S,
  content: string,
):
  | { ok: true; data: z.output<S> }
  | { ok: false; error: string; reason: StructuredParseFailureReason } {
  let json: unknown;
  try {
    json = JSON.parse(stripCodeFences(content));
  } catch {
    return { ok: false, error: "Response was not valid JSON", reason: "invalid_json" };
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    const summary = result.error.issues
      .slice(0, 10)
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    return {
      ok: false,
      error: `Schema validation failed: ${summary}`,
      reason: "schema_validation",
    };
  }
  return { ok: true, data: result.data as z.output<S> };
}

/**
 * Detect a response that was cut off by the output-token cap.
 *
 * The provider reports `finish_reason = "length"` when generation hit
 * `maxOutputTokens`; some OpenAI-compatible gateways omit/rename that, so a
 * response that consumed (almost) the whole output budget AND is not valid
 * JSON is treated as truncated too. Truncation is deterministic at
 * temperature 0 with the same cap, so the one correction retry is skipped for
 * it instead of spending tokens on a request that cannot succeed.
 */
function isTruncatedCompletion(
  completion: ChatCompletionResult,
  maxOutputTokens: number,
  failureReason: StructuredParseFailureReason,
): boolean {
  const reason = (completion.finishReason ?? "").toLowerCase();
  if (reason === "length" || reason === "max_tokens") return true;
  const outputTokens = completion.usage.outputTokens;
  return (
    failureReason === "invalid_json" &&
    typeof outputTokens === "number" &&
    outputTokens >= maxOutputTokens
  );
}

function stripCodeFences(content: string): string {
  const trimmed = content.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fence && fence[1] ? fence[1].trim() : trimmed;
}

/**
 * Validate assistant citations against the authorized source ids supplied in
 * the context. A valid Zod shape is not enough: the model may invent or
 * reference ids that were never in the context. Citations whose `sourceType`
 * + `sourceId` are not in `authorizedSourceKeys` are removed and counted.
 */
export function validateAssistantCitations<T>(
  data: T,
  authorizedSourceKeys: ReadonlySet<string>,
): { data: T; rejectedCount: number } {
  if (typeof data !== "object" || data === null || !("citations" in data)) {
    return { data, rejectedCount: 0 };
  }
  const citations = (data as { citations?: unknown }).citations;
  if (!Array.isArray(citations)) return { data, rejectedCount: 0 };

  const kept: unknown[] = [];
  let rejectedCount = 0;
  for (const citation of citations) {
    if (typeof citation !== "object" || citation === null) {
      rejectedCount += 1;
      continue;
    }
    const { sourceType, sourceId } = citation as { sourceType?: unknown; sourceId?: unknown };
    if (
      typeof sourceType === "string" &&
      typeof sourceId === "string" &&
      authorizedSourceKeys.has(`${sourceType}:${sourceId}`)
    ) {
      kept.push(citation);
    } else {
      rejectedCount += 1;
    }
  }
  return {
    data: { ...(data as Record<string, unknown>), citations: kept } as T,
    rejectedCount,
  };
}

/**
 * Structured completion with a bounded project context.
 *
 * The context and question are wrapped as untrusted data using randomized
 * delimiters and delimiter neutralization (see prompt-safety). When
 * `authorizedSourceKeys` is supplied, any citation referencing a source id
 * outside that set is removed and counted.
 */
export async function generateWithContext<TSchema extends z.ZodType>(
  supabase: AppSupabaseClient,
  input: Omit<GenerateStructuredInput<TSchema>, "userContent"> & {
    question: string;
    context: string;
    authorizedSourceKeys?: ReadonlySet<string>;
  },
): Promise<GenerateStructuredResult<z.infer<TSchema>>> {
  const limits = getAiLimits();
  const context =
    input.context.length > limits.contextMaxChars
      ? input.context.slice(0, limits.contextMaxChars)
      : input.context;

  const userContent = buildUntrustedUserMessage({ context, question: input.question });

  const result = await generateStructured(supabase, {
    task: input.task,
    prompt: input.prompt,
    userContent,
    actor: input.actor,
    maxOutputTokens: input.maxOutputTokens,
    allowCorrectionRetry: input.allowCorrectionRetry,
    idempotencyKey: input.idempotencyKey,
  });

  if (input.authorizedSourceKeys) {
    const { data, rejectedCount } = validateAssistantCitations(
      result.data,
      input.authorizedSourceKeys,
    );
    if (rejectedCount > 0) {
      logger.warn("Removed assistant citations referencing unauthorized sources", {
        feature: input.task,
        rejectedCount,
      });
    }
    return { ...result, data, rejectedCitations: rejectedCount };
  }

  return result;
}
