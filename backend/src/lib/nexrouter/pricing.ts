import "server-only";
import { getServerEnv } from "@/lib/env/server";

/**
 * Externalized model pricing for cost ESTIMATION.
 *
 * Rules:
 * - Prices are configured via NEXROUTER_PRICING (JSON) — never hardcoded.
 * - Pricing carries a version and effective date; unknown models yield null.
 * - Estimates are application-side approximations only. Actual NexRouter
 *   charges must be reconciled against the NexRouter usage/billing dashboard.
 * - Cached input tokens are billed at the cached input rate when both the
 *   provider reported cached tokens and the pricing entry defines a cached
 *   rate; otherwise they are billed at the standard input rate.
 */

export interface ModelPricing {
  /** USD per 1M input tokens. */
  inputPerMillion: number;
  /** USD per 1M output tokens. */
  outputPerMillion: number;
  /** Optional USD per 1M cached input tokens. */
  cachedInputPerMillion?: number;
}

export interface PricingTable {
  version: string;
  effectiveDate: string;
  currency: "USD";
  models: Record<string, ModelPricing>;
}

interface RawPricing {
  version?: unknown;
  effectiveDate?: unknown;
  currency?: unknown;
  models?: unknown;
}

function parsePricing(): PricingTable | null {
  const raw = getServerEnv().NEXROUTER_PRICING;
  if (!raw) return null;

  let parsed: RawPricing;
  try {
    parsed = JSON.parse(raw) as RawPricing;
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  if (typeof parsed.version !== "string" || typeof parsed.effectiveDate !== "string") {
    return null;
  }
  if (typeof parsed.models !== "object" || parsed.models === null) return null;

  const models: Record<string, ModelPricing> = {};
  for (const [modelId, entry] of Object.entries(parsed.models as Record<string, unknown>)) {
    if (typeof entry !== "object" || entry === null) continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.inputPerMillion !== "number" || typeof e.outputPerMillion !== "number") continue;
    models[modelId] = {
      inputPerMillion: e.inputPerMillion,
      outputPerMillion: e.outputPerMillion,
      ...(typeof e.cachedInputPerMillion === "number"
        ? { cachedInputPerMillion: e.cachedInputPerMillion }
        : {}),
    };
  }

  return {
    version: parsed.version,
    effectiveDate: parsed.effectiveDate,
    currency: "USD",
    models,
  };
}

export interface CostEstimate {
  estimatedCost: number | null;
  pricingVersion: string | null;
}

/** Look up the configured pricing entry for a model (null when unknown). */
export function getModelPricing(modelId: string): ModelPricing | null {
  const table = parsePricing();
  if (!table) return null;
  return table.models[modelId] ?? null;
}

/** Current pricing table version (null when no valid pricing is configured). */
export function getPricingVersion(): string | null {
  return parsePricing()?.version ?? null;
}

export interface BudgetReservationEstimate {
  /** Worst-case estimated cost for one logical request (USD, rounded up). */
  reservedCostUsd: number;
  pricingVersion: string | null;
}

/**
 * Approximate token-count overheads used for conservative reservations.
 * These are heuristics, not a provider tokenizer.
 */
const ASCII_CHARS_PER_TOKEN = 4;
const NON_ASCII_TOKENS_PER_CODEPOINT = 2; // CJK / accented / 2-3 byte UTF-8
const ASTRAL_TOKENS_PER_CODEPOINT = 4; // emoji and other 4-byte code points
const REQUEST_OVERHEAD_TOKENS = 16; // message framing
const STRUCTURED_OUTPUT_OVERHEAD_TOKENS = 64; // JSON schema / formatting

/**
 * Conservative input-token estimate for a piece of text.
 *
 * Limitations (documented — this is NOT the provider's tokenizer):
 * - ASCII is assumed ~4 characters per token (a heuristic; real tokenizers
 *   differ per model and per content).
 * - Non-ASCII text is charged more per character (CJK is often 1-2 tokens per
 *   character, accented Latin 1-2; emoji / astral code points can be several
 *   tokens). This deliberately over-estimates non-English content so a
 *   non-Latin request is never reserved cheaper than its real cost.
 * - Combining marks, zero-width characters and invisible formatting characters
 *   may still be under-counted.
 * - It cannot know provider-side tokenization quirks, cached-token discounts,
 *   hidden reasoning tokens or JSON-schema framing exactly.
 * - Therefore it is NOT a guarantee of the maximum actual provider cost.
 */
export function estimateInputTokens(
  text: string,
  options?: { structuredOutput?: boolean },
): number {
  let ascii = 0;
  let nonAscii = 0;
  let astral = 0;
  for (const ch of text) {
    const codePoint = ch.codePointAt(0)!;
    if (codePoint < 0x80) ascii += 1;
    else if (codePoint >= 0x10000) astral += 1;
    else nonAscii += 1;
  }
  const tokens =
    Math.ceil(ascii / ASCII_CHARS_PER_TOKEN) +
    nonAscii * NON_ASCII_TOKENS_PER_CODEPOINT +
    astral * ASTRAL_TOKENS_PER_CODEPOINT +
    REQUEST_OVERHEAD_TOKENS +
    (options?.structuredOutput ? STRUCTURED_OUTPUT_OVERHEAD_TOKENS : 0);
  return Math.max(1, tokens);
}

/**
 * Estimate a conservative (worst-case) cost reservation for one logical AI
 * request before it is sent. Covers:
 * - all retry attempts (1 + maxRetries) on the primary model per invocation,
 * - the explicit fallback model attempt when configured,
 * - the correction invocation for structured outputs when allowed,
 * - account failover attempts, bounded PER LOGICAL REQUEST by
 *   `accountFailoverMax` (F): each failover attempt costs at most
 *   max(P, Q), and F is NOT multiplied by invocations (correction cannot
 *   spend extra failover budget),
 * - a conservative Unicode-aware input-token estimate (see estimateInputTokens).
 *
 * Formula:
 *   ceil_micro_usd( I * ((1 + R) * P + Q) + F * max(P, Q) )
 * where I = invocations, R = maxRetries, P = per-attempt primary cost,
 * Q = per-attempt fallback cost (0 when no fallback), F = accountFailoverMax.
 * With F = 0 this is numerically identical to the previous formula
 * I * ((1 + R) * P + Q).
 *
 * IMPORTANT: this bounds the NUMBER OF ATTEMPTS based on an estimate; it is
 * NOT a guarantee of the maximum actual provider cost (tokenizer differences,
 * cached/reasoning tokens, JSON framing and correction overhead can exceed
 * the heuristic input estimate).
 *
 * Returns null when pricing for the primary or fallback model is unknown —
 * callers must treat that as a hard preflight failure so an unpriced model
 * cannot bypass spending protection.
 *
 * The reservation is an application-side estimate, not a spending cap: actual
 * provider billing can differ (tokenizer, cached/reasoning tokens, rounding).
 */
export function estimateBudgetReservation(input: {
  primaryModel: string;
  fallbackModel: string | null;
  maxRetries: number;
  inputText: string;
  maxOutputTokens: number;
  invocations?: number;
  structuredOutput?: boolean;
  /** Account failover budget PER LOGICAL REQUEST (default 0 = disabled). */
  accountFailoverMax?: number;
}): BudgetReservationEstimate | null {
  const table = parsePricing();
  if (!table) return null;

  const primary = table.models[input.primaryModel];
  if (!primary) return null;

  let fallback: ModelPricing | undefined;
  if (input.fallbackModel) {
    fallback = table.models[input.fallbackModel];
    if (!fallback) return null;
  }

  const estimatedInputTokens = estimateInputTokens(input.inputText, {
    structuredOutput: input.structuredOutput,
  });
  const perAttempt = (p: ModelPricing) =>
    (estimatedInputTokens * p.inputPerMillion + input.maxOutputTokens * p.outputPerMillion) /
    1_000_000;

  const invocations = Math.max(1, input.invocations ?? 1);
  const primaryAttempts = 1 + Math.max(0, input.maxRetries);
  const primaryPerAttempt = perAttempt(primary);
  const fallbackPerAttempt = fallback ? perAttempt(fallback) : 0;
  const perInvocation = primaryPerAttempt * primaryAttempts + fallbackPerAttempt;

  // F is a per-logical-request budget shared by all invocations: it is added
  // OUTSIDE the invocations multiplier.
  const rawFailover = input.accountFailoverMax ?? 0;
  const failoverMax = Number.isFinite(rawFailover) ? Math.max(0, Math.floor(rawFailover)) : 0;
  const failoverTerm = failoverMax * Math.max(primaryPerAttempt, fallbackPerAttempt);

  // Round UP to 6 decimals (micro-USD) once, on the final total, so the
  // reservation is never below the estimate. F = 0 keeps the legacy result
  // bit-for-bit (perInvocation * invocations + 0).
  const raw = perInvocation * invocations + failoverTerm;
  const reservedCostUsd = Math.ceil(raw * 1_000_000) / 1_000_000;

  return { reservedCostUsd, pricingVersion: table.version };
}

/**
 * Estimate cost in USD for one request. Returns null when pricing for the
 * model is unknown or token counts are missing.
 */
export function estimateCost(input: {
  modelId: string;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens?: number | null;
}): CostEstimate {
  const table = parsePricing();
  if (!table) return { estimatedCost: null, pricingVersion: null };

  const pricing = table.models[input.modelId];
  if (!pricing) return { estimatedCost: null, pricingVersion: table.version };

  if (input.inputTokens === null || input.outputTokens === null) {
    return { estimatedCost: null, pricingVersion: table.version };
  }

  const cached =
    typeof input.cachedInputTokens === "number" && pricing.cachedInputPerMillion !== undefined
      ? Math.min(Math.max(0, input.cachedInputTokens), input.inputTokens)
      : 0;
  const standardInput = input.inputTokens - cached;
  const cachedRate = pricing.cachedInputPerMillion ?? pricing.inputPerMillion;

  const cost =
    (standardInput * pricing.inputPerMillion +
      cached * cachedRate +
      input.outputTokens * pricing.outputPerMillion) /
    1_000_000;

  // Round to 6 decimals to match numeric(12,6) in ai_usage_logs.
  return {
    estimatedCost: Math.round(cost * 1_000_000) / 1_000_000,
    pricingVersion: table.version,
  };
}
