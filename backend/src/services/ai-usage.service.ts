import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/security/logger";
import { estimateCost } from "@/lib/nexrouter/pricing";
import type { ProviderAttemptRecord, RequestStatus } from "@/lib/nexrouter/types";

/**
 * Durable provider-attempt ledger backed by ai_usage_logs (Phase 4A.6).
 *
 * ai_usage_logs is the single accounting ledger: one row per provider attempt,
 * rows of one logical request share `request_group_id`. The lifecycle is:
 *   1. `startAttempt` inserts a row with request_status = 'started' BEFORE the
 *      outbound provider call. If this fails, the provider is not called.
 *   2. `finalizeAttempt` updates that row in place once the attempt finishes
 *      (status, tokens, provider request id, duration, retry/fallback
 *      metadata, estimated cost). A database trigger only allows the
 *      transition from 'started' to a terminal status and rejects identity
 *      changes, so duplicate finalization is rejected (returns false).
 *
 * Atomicity limitation: the provider HTTP call and PostgreSQL do not share a
 * transaction. If the process dies after the provider returns (and may have
 * billed) but before finalization, the row remains 'started' with null tokens
 * and estimated cost — visible for reconciliation and never silently dropped.
 *
 * All writes use the server-only service-role client. Authenticated users may
 * only SELECT their own rows (RLS); INSERT/UPDATE/DELETE are revoked.
 */

export interface StartAttemptInput {
  requestGroupId: string;
  attemptIndex: number;
  userId: string;
  projectId: string | null;
  featureName: string;
  taskTier: string;
  promptId: string;
  promptVersion: string;
  modelId: string;
  retryCount: number;
  fallbackUsed: boolean;
  fallbackFromModel: string | null;
  /** Opaque provider account label (never a key). */
  providerAccountId: string;
  accountFailoverUsed: boolean;
  accountFailoverFrom: string | null;
}

/** Insert the 'started' row BEFORE the provider call. Returns the row id. */
export async function startAttempt(input: StartAttemptInput): Promise<string> {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    throw new AppError("INTERNAL_ERROR", "AI attempt logging is not configured");
  }

  const { data, error } = await admin
    .from("ai_usage_logs")
    .insert({
      request_group_id: input.requestGroupId,
      attempt_index: input.attemptIndex,
      user_id: input.userId,
      project_id: input.projectId,
      feature_name: input.featureName,
      task_tier: input.taskTier,
      prompt_id: input.promptId,
      prompt_version: input.promptVersion,
      model_id: input.modelId,
      request_status: "started",
      retry_count: input.retryCount,
      fallback_used: input.fallbackUsed,
      fallback_from_model: input.fallbackFromModel,
      provider_account_id: input.providerAccountId,
      account_failover_used: input.accountFailoverUsed,
      account_failover_from: input.accountFailoverFrom,
    })
    .select("id")
    .single();

  if (error || !data) {
    logger.error("Failed to persist AI attempt start", {
      feature: input.featureName,
      error,
    });
    throw new AppError("AI_UNAVAILABLE", "AI service is temporarily unavailable");
  }
  return data.id;
}

export interface FinalizeAttemptInput {
  modelId: string;
  status: RequestStatus;
  providerRequestId: string | null;
  usage: ProviderAttemptRecord["usage"];
  durationMs: number;
  retryCount: number;
  fallbackUsed: boolean;
  fallbackFromModel: string | null;
  errorCode: string | null;
}

/**
 * Finalize a started attempt. Only rows still in 'started' are updated, so a
 * second finalization returns false (duplicate finalization is rejected).
 */
export async function finalizeAttempt(
  attemptId: string,
  input: FinalizeAttemptInput,
): Promise<boolean> {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    logger.warn("AI attempt finalization skipped: admin client unavailable");
    return false;
  }

  const cost = estimateCost({
    modelId: input.modelId,
    inputTokens: input.usage.inputTokens,
    outputTokens: input.usage.outputTokens,
    cachedInputTokens: input.usage.cachedInputTokens,
  });

  const { data, error } = await admin
    .from("ai_usage_logs")
    .update({
      request_status: input.status,
      provider_request_id: input.providerRequestId,
      input_tokens: input.usage.inputTokens,
      output_tokens: input.usage.outputTokens,
      total_tokens: input.usage.totalTokens,
      duration_ms: input.durationMs,
      retry_count: input.retryCount,
      fallback_used: input.fallbackUsed,
      fallback_from_model: input.fallbackFromModel,
      error_code: input.errorCode,
      estimated_cost: cost.estimatedCost,
      pricing_version: cost.pricingVersion,
      finished_at: new Date().toISOString(),
    })
    .eq("id", attemptId)
    .eq("request_status", "started")
    .select("id");

  if (error) {
    logger.warn("Failed to finalize AI attempt", { error });
    return false;
  }
  return (data ?? []).length > 0;
}
