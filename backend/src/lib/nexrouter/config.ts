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
  /** Enabled provider accounts in configured order (legacy key = "default"). */
  accounts: NexRouterAccount[];
}

/**
 * One operator-configured provider account. The API key is server-only and
 * never persisted or logged; `id` is an opaque label safe to store in
 * ai_usage_logs (never an email, name or secret).
 */
export interface NexRouterAccount {
  id: string;
  apiKey: string;
}

export interface AccountConfigResult {
  /** Enabled accounts only, in configured order. */
  accounts: NexRouterAccount[];
  /** Safe configuration error (names only; never includes values). */
  error: string | null;
  /** True when NEXROUTER_ACCOUNTS was provided (authoritative over legacy). */
  accountsConfigured: boolean;
}

/**
 * Account pinning plan for ONE logical AI request. Phase A always pins to the
 * first enabled account with failoverMax = 0 (account failover stays OFF).
 */
export interface AccountPlan {
  pinnedAccountId: string;
  candidates: string[];
  failoverMax: number;
}

const ACCOUNT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;

/**
 * Parse the multi-account configuration (NEXROUTER_ACCOUNTS) with backward
 * compatibility for the legacy single NEXROUTER_API_KEY.
 *
 * Rules:
 * - NEXROUTER_ACCOUNTS unset: legacy key becomes account id "default".
 * - NEXROUTER_ACCOUNTS set: it is authoritative; the legacy key is ignored.
 *   Any invalid entry invalidates the whole list (no usable accounts), and the
 *   error string only names the variable/field/index — never a value.
 * - Entries with enabled: false are excluded from routing.
 */
export function parseNexRouterAccounts(input: {
  NEXROUTER_ACCOUNTS?: string;
  NEXROUTER_API_KEY?: string;
}): AccountConfigResult {
  const raw = input.NEXROUTER_ACCOUNTS;
  if (raw === undefined) {
    const legacy = input.NEXROUTER_API_KEY;
    if (typeof legacy === "string" && legacy.length > 0) {
      return {
        accounts: [{ id: "default", apiKey: legacy }],
        error: null,
        accountsConfigured: false,
      };
    }
    return { accounts: [], error: null, accountsConfigured: false };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      accounts: [],
      error: "NEXROUTER_ACCOUNTS: invalid JSON",
      accountsConfigured: true,
    };
  }
  if (!Array.isArray(parsed)) {
    return {
      accounts: [],
      error: "NEXROUTER_ACCOUNTS: must be a JSON array",
      accountsConfigured: true,
    };
  }

  const seen = new Set<string>();
  const accounts: NexRouterAccount[] = [];
  for (let i = 0; i < parsed.length; i += 1) {
    const prefix = `NEXROUTER_ACCOUNTS[${i}]`;
    const entry: unknown = parsed[i];
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      return { accounts: [], error: `${prefix}: must be an object`, accountsConfigured: true };
    }
    const record = entry as Record<string, unknown>;
    if (typeof record.id !== "string" || !ACCOUNT_ID_PATTERN.test(record.id)) {
      return { accounts: [], error: `${prefix}.id: invalid account id`, accountsConfigured: true };
    }
    if (seen.has(record.id)) {
      return { accounts: [], error: `${prefix}.id: duplicate account id`, accountsConfigured: true };
    }
    seen.add(record.id);
    if (typeof record.apiKey !== "string" || record.apiKey.trim().length === 0) {
      return { accounts: [], error: `${prefix}.apiKey: missing API key`, accountsConfigured: true };
    }
    if (record.enabled !== undefined && typeof record.enabled !== "boolean") {
      return { accounts: [], error: `${prefix}.enabled: must be a boolean`, accountsConfigured: true };
    }
    if (record.enabled === false) continue;
    accounts.push({ id: record.id, apiKey: record.apiKey });
  }

  return { accounts, error: null, accountsConfigured: true };
}

/** Account configuration derived from the validated server environment. */
export function getNexRouterAccountConfig(): AccountConfigResult {
  const env = getServerEnv();
  return parseNexRouterAccounts({
    NEXROUTER_ACCOUNTS: env.NEXROUTER_ACCOUNTS,
    NEXROUTER_API_KEY: env.NEXROUTER_API_KEY,
  });
}

/** Enabled provider accounts in configured order (empty when none usable). */
export function getNexRouterAccounts(): NexRouterAccount[] {
  return getNexRouterAccountConfig().accounts;
}

export function getNexRouterConfig(): NexRouterConfig {
  const env = getServerEnv();
  const { accounts } = getNexRouterAccountConfig();
  return {
    apiKey: accounts[0]?.apiKey ?? null,
    baseUrl: env.NEXROUTER_BASE_URL.replace(/\/+$/, ""),
    timeoutMs: env.NEXROUTER_TIMEOUT_MS,
    maxRetries: env.NEXROUTER_MAX_RETRIES,
    accounts,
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
