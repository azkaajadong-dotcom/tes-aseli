import "server-only";
import { getServerEnv } from "@/lib/env/server";

/**
 * NexRouter runtime configuration.
 *
 * All values are server-only. The API key is never exposed to the browser and
 * never logged. Model IDs are always supplied via environment variables; this
 * module contains no model IDs.
 */

export type TaskTier = "fast" | "balanced" | "reasoning";

export const TASK_TIERS: readonly TaskTier[] = ["fast", "balanced", "reasoning"];

export type AiTask =
  | "idea_analysis"
  | "problem_identification"
  | "idea_dna"
  | "reference_extraction"
  | "reference_discovery"
  | "element_transformation"
  | "concept_generation"
  | "concept_comparison"
  | "blueprint_generation"
  | "evaluation_suggestion"
  | "assistant";

export interface NexRouterConfig {
  apiKey: string | null;
  baseUrl: string;
  timeoutMs: number;
  maxRetries: number;
}

export function getNexRouterConfig(): NexRouterConfig {
  const env = getServerEnv();
  return {
    apiKey: env.NEXROUTER_API_KEY ?? null,
    baseUrl: env.NEXROUTER_BASE_URL.replace(/\/+$/, ""),
    timeoutMs: env.NEXROUTER_TIMEOUT_MS,
    maxRetries: env.NEXROUTER_MAX_RETRIES,
  };
}

export interface AiLimits {
  userDaily: number;
  projectDaily: number;
  concurrent: number;
  maxInputChars: number;
  maxOutputTokens: Record<TaskTier, number>;
  contextMaxChars: number;
  /** Overall deadline for one logical AI request (ms). */
  requestDeadlineMs: number;
  /** Quota reservation lease (seconds): deadline + safety margin. */
  reservationLeaseSeconds: number;
  /** Idempotency record retention (seconds). */
  idempotencyTtlSeconds: number;
  /** Rolling-24h estimated-cost budget per user (USD). */
  userDailyBudgetUsd: number;
  /** Rolling-24h estimated-cost budget per project (USD). */
  projectDailyBudgetUsd: number;
}

export function getAiLimits(): AiLimits {
  const env = getServerEnv();
  return {
    userDaily: env.AI_QUOTA_USER_DAILY,
    projectDaily: env.AI_QUOTA_PROJECT_DAILY,
    concurrent: env.AI_QUOTA_CONCURRENT,
    maxInputChars: env.AI_MAX_INPUT_CHARS,
    maxOutputTokens: {
      fast: env.AI_MAX_OUTPUT_TOKENS_FAST,
      balanced: env.AI_MAX_OUTPUT_TOKENS_BALANCED,
      reasoning: env.AI_MAX_OUTPUT_TOKENS_REASONING,
    },
    contextMaxChars: env.AI_CONTEXT_MAX_CHARS,
    requestDeadlineMs: env.AI_REQUEST_DEADLINE_MS,
    reservationLeaseSeconds:
      Math.ceil(env.AI_REQUEST_DEADLINE_MS / 1000) + env.AI_RESERVATION_MARGIN_SECONDS,
    idempotencyTtlSeconds: env.AI_IDEMPOTENCY_TTL_SECONDS,
    userDailyBudgetUsd: env.AI_BUDGET_USER_DAILY_USD,
    projectDailyBudgetUsd: env.AI_BUDGET_PROJECT_DAILY_USD,
  };
}
