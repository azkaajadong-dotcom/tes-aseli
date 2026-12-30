import "server-only";
import { AppError } from "@/lib/errors/app-error";
import { getNexRouterConfig, getNexRouterAccountConfig } from "@/lib/nexrouter/config";
import { getModelCapabilities } from "@/lib/nexrouter/models";
import { estimateBudgetReservation } from "@/lib/nexrouter/pricing";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ResolvedModel } from "@/lib/nexrouter/models";
import type { ModelCapabilities } from "@/lib/nexrouter/types";

/**
 * Provider preflight (Phase 4A.6, extended for Phase A multi-account).
 *
 * Every mandatory prerequisite is verified BEFORE any paid provider call:
 *  1. A provider account is configured (NEXROUTER_ACCOUNTS with at least one
 *     enabled entry, or the legacy NEXROUTER_API_KEY as account "default").
 *  2. The selected model is configured (resolved by the caller; missing model
 *     throws ModelNotConfiguredError before this runs).
 *  3. Required model capabilities are known or conservatively supported.
 *  4. SUPABASE_SERVICE_ROLE_KEY is configured and the server-only admin client
 *     (usage logging + durable attempt ledger) is available.
 *  5. Pricing for the primary model (and the fallback model, if configured) is
 *     known, so an unpriced model cannot bypass monetary budget protection.
 *  6. A conservative worst-case estimated cost can be computed for the
 *     reservation (returned to the caller, which reserves it atomically).
 *
 * Phase A: account failover is OFF (effective failover budget F = 0), so the
 * reservation formula is numerically identical to the previous single-account
 * formula. No provider account state table is read.
 *
 * A failure here throws a safe AppError and guarantees no outbound provider
 * request is made.
 */

export type PreflightFailure =
  | "missing_api_key"
  | "no_usable_provider_account"
  | "unsupported_capabilities"
  | "logging_unavailable"
  | "pricing_unavailable";

export class AiPreflightError extends AppError {
  constructor(
    public readonly reason: PreflightFailure,
    message: string,
  ) {
    super("AI_UNAVAILABLE", message, { cause: { preflight: reason } });
    this.name = "AiPreflightError";
  }
}

export interface PreflightResult {
  reservedCostUsd: number;
  pricingVersion: string | null;
  capabilities: ModelCapabilities;
}

export function runProviderPreflight(input: {
  resolved: ResolvedModel;
  /** The full text that will be sent (system + user content). */
  inputText: string;
  maxOutputTokens: number;
  /** Whether the task requires JSON output (structured output / json mode). */
  requiresJson: boolean;
  /** Number of provider invocations this logical request may make (1 or 2). */
  invocations: number;
}): PreflightResult {
  const config = getNexRouterConfig();
  if (config.accounts.length === 0) {
    const accountConfig = getNexRouterAccountConfig();
    // Legacy compatibility: when neither NEXROUTER_ACCOUNTS nor
    // NEXROUTER_API_KEY is set, keep reporting the historical reason
    // "missing_api_key". An invalid/empty NEXROUTER_ACCOUNTS reports the new
    // reason instead.
    const reason: PreflightFailure = accountConfig.accountsConfigured
      ? "no_usable_provider_account"
      : "missing_api_key";
    throw new AiPreflightError(
      reason,
      "AI provider is not configured",
    );
  }

  // Server-only usage logging and attempt ledger must be available.
  if (!createSupabaseAdminClient()) {
    throw new AiPreflightError(
      "logging_unavailable",
      "AI usage logging is not configured",
    );
  }

  const capabilities = getModelCapabilities(input.resolved.modelId);
  if (input.requiresJson && !capabilities.structuredOutputs && !capabilities.jsonMode) {
    throw new AiPreflightError(
      "unsupported_capabilities",
      "The configured AI model does not support the required output format",
    );
  }

  const estimate = estimateBudgetReservation({
    primaryModel: input.resolved.modelId,
    fallbackModel: input.resolved.fallbackModel,
    maxRetries: config.maxRetries,
    inputText: input.inputText,
    maxOutputTokens: input.maxOutputTokens,
    invocations: input.invocations,
    structuredOutput: input.requiresJson,
    // Phase A: account failover is OFF. The effective failover budget is 0
    // regardless of the number of configured accounts.
    accountFailoverMax: 0,
  });
  if (!estimate) {
    // Unknown pricing for the primary or fallback model: refuse to call the
    // provider rather than allowing an unpriced model to bypass the budget.
    throw new AiPreflightError(
      "pricing_unavailable",
      "AI model pricing is not configured",
    );
  }

  return {
    reservedCostUsd: estimate.reservedCostUsd,
    pricingVersion: estimate.pricingVersion,
    capabilities,
  };
}
