import "server-only";
import { z } from "zod";
import { getPublicEnv } from "@/lib/env/public";

/**
 * Server-side environment validation.
 *
 * Design rules:
 * - Secrets are read lazily and never logged.
 * - Public values use NEXT_PUBLIC_*; secrets never do.
 * - The service-role key is optional; its absence simply disables the admin
 *   client. It is validated separately so the app can run without it.
 * - AI configuration is validated separately and does not block the app from
 *   booting (the AI module requires an explicitly configured model).
 */

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),

  // Public origin of the web app used to build emailed confirmation/reset
  // links (never read from request input). Optional locally; required in
  // production (enforced by getSiteOrigin()).
  KARSAVENA_SITE_URL: z.url().optional(),

  // --- NexRouter (Phase 4A) -----------------------------------------------
  NEXROUTER_API_KEY: z.string().min(1).optional(),
  // Optional JSON array of operator-configured provider accounts:
  // [{"id":"primary","apiKey":"...","enabled":true}]. Phase A records account
  // identity only; account failover stays disabled.
  NEXROUTER_ACCOUNTS: z.string().min(1).optional(),
  NEXROUTER_BASE_URL: z.url().default("https://api.nexrouter.ai/v1"),
  // Legacy single-model fallback (kept for backward compatibility).
  NEXROUTER_MODEL: z.string().min(1).optional(),
  // Legacy tier aliases from Phase 2 (.env.example): ECONOMY=fast, STANDARD=balanced.
  NEXROUTER_MODEL_ECONOMY: z.string().min(1).optional(),
  NEXROUTER_MODEL_STANDARD: z.string().min(1).optional(),
  // Phase 4A tier configuration.
  NEXROUTER_MODEL_FAST: z.string().min(1).optional(),
  NEXROUTER_MODEL_BALANCED: z.string().min(1).optional(),
  NEXROUTER_MODEL_REASONING: z.string().min(1).optional(),
  // Optional task-specific overrides.
  NEXROUTER_MODEL_IDEA_ANALYSIS: z.string().min(1).optional(),
  NEXROUTER_MODEL_PROBLEM_IDENTIFICATION: z.string().min(1).optional(),
  NEXROUTER_MODEL_IDEA_DNA: z.string().min(1).optional(),
  NEXROUTER_MODEL_REFERENCE_EXTRACTION: z.string().min(1).optional(),
  NEXROUTER_MODEL_REFERENCE_DISCOVERY: z.string().min(1).optional(),
  NEXROUTER_MODEL_ELEMENT_TRANSFORMATION: z.string().min(1).optional(),
  NEXROUTER_MODEL_CONCEPT_GENERATION: z.string().min(1).optional(),
  NEXROUTER_MODEL_CONCEPT_COMPARISON: z.string().min(1).optional(),
  NEXROUTER_MODEL_BLUEPRINT_GENERATION: z.string().min(1).optional(),
  NEXROUTER_MODEL_EVALUATION_SUGGESTION: z.string().min(1).optional(),
  NEXROUTER_MODEL_ASSISTANT: z.string().min(1).optional(),
  // Optional explicit fallback model (only used when configured).
  NEXROUTER_FALLBACK_MODEL: z.string().min(1).optional(),
  // Optional JSON object mapping model id -> partial ModelCapabilities.
  NEXROUTER_MODEL_CAPABILITIES: z.string().min(1).optional(),
  // Externalized pricing JSON: { version, effectiveDate, currency, models }.
  NEXROUTER_PRICING: z.string().min(1).optional(),
  NEXROUTER_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
  NEXROUTER_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  // Bounded overall deadline for one logical AI request (all attempts,
  // retries, Retry-After waits and fallback). The quota lease is derived from
  // this so an active request can never outlive its reservation.
  AI_REQUEST_DEADLINE_MS: z.coerce.number().int().positive().default(180000),
  // Extra seconds added to the reservation lease beyond the deadline.
  AI_RESERVATION_MARGIN_SECONDS: z.coerce.number().int().min(0).default(30),
  // How long a completed idempotency record is retained (seconds).
  AI_IDEMPOTENCY_TTL_SECONDS: z.coerce.number().int().positive().default(86400),

  // --- AI limits / budget protection (Phase 4A) ---------------------------
  // Rolling-24h estimated-cost budgets (USD). These are application-side
  // estimates from NEXROUTER_PRICING, NOT NexRouter billing; also configure
  // provider-side spending limits.
  AI_BUDGET_USER_DAILY_USD: z.coerce.number().positive().default(5),
  AI_BUDGET_PROJECT_DAILY_USD: z.coerce.number().positive().default(20),
  AI_QUOTA_USER_DAILY: z.coerce.number().int().positive().default(50),
  AI_QUOTA_PROJECT_DAILY: z.coerce.number().int().positive().default(200),
  AI_QUOTA_CONCURRENT: z.coerce.number().int().positive().default(2),
  AI_MAX_INPUT_CHARS: z.coerce.number().int().positive().default(60000),
  AI_MAX_OUTPUT_TOKENS_FAST: z.coerce.number().int().positive().default(512),
  // Reference discovery (5 leads) produced 2,388-2,991 output tokens in
  // production; the previous 2048 default cut the JSON off mid-object.
  AI_MAX_OUTPUT_TOKENS_BALANCED: z.coerce.number().int().positive().default(4096),
  AI_MAX_OUTPUT_TOKENS_REASONING: z.coerce.number().int().positive().default(4096),
  AI_CONTEXT_MAX_CHARS: z.coerce.number().int().positive().default(20000),

  // --- HTTP rate limiting (Phase P) ---------------------------------------
  // Database-backed sliding-window limits for sensitive auth and AI routes.
  // Auth account buckets are keyed per (client IP, email, action); the IP
  // ceiling combines login + register per client IP; AI buckets are keyed by
  // the verified session user in the database.
  HTTP_RATE_LIMIT_AUTH_ACCOUNT_MAX: z.coerce.number().int().positive().default(10),
  HTTP_RATE_LIMIT_AUTH_ACCOUNT_WINDOW_SECONDS: z.coerce.number().int().positive().default(900),
  HTTP_RATE_LIMIT_AUTH_IP_MAX: z.coerce.number().int().positive().default(300),
  HTTP_RATE_LIMIT_AUTH_IP_WINDOW_SECONDS: z.coerce.number().int().positive().default(900),
  HTTP_RATE_LIMIT_AI_MAX: z.coerce.number().int().positive().default(60),
  HTTP_RATE_LIMIT_AI_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  // Optional server-only secret used to HMAC rate-limit subjects. When unset,
  // SUPABASE_SERVICE_ROLE_KEY (if configured) is used; without either, the
  // digest is unkeyed (still non-reversible, but offline-computable).
  HTTP_RATE_LIMIT_PEPPER: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class EnvironmentValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration: ${issues.join("; ")}`);
    this.name = "EnvironmentValidationError";
  }
}

let cachedEnv: ServerEnv | null = null;

const SERVER_ENV_KEYS = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "KARSAVENA_SITE_URL",
  "NEXROUTER_API_KEY",
  "NEXROUTER_ACCOUNTS",
  "NEXROUTER_BASE_URL",
  "NEXROUTER_MODEL",
  "NEXROUTER_MODEL_ECONOMY",
  "NEXROUTER_MODEL_STANDARD",
  "NEXROUTER_MODEL_FAST",
  "NEXROUTER_MODEL_BALANCED",
  "NEXROUTER_MODEL_REASONING",
  "NEXROUTER_MODEL_IDEA_ANALYSIS",
  "NEXROUTER_MODEL_PROBLEM_IDENTIFICATION",
  "NEXROUTER_MODEL_IDEA_DNA",
  "NEXROUTER_MODEL_REFERENCE_EXTRACTION",
  "NEXROUTER_MODEL_REFERENCE_DISCOVERY",
  "NEXROUTER_MODEL_ELEMENT_TRANSFORMATION",
  "NEXROUTER_MODEL_CONCEPT_GENERATION",
  "NEXROUTER_MODEL_CONCEPT_COMPARISON",
  "NEXROUTER_MODEL_BLUEPRINT_GENERATION",
  "NEXROUTER_MODEL_EVALUATION_SUGGESTION",
  "NEXROUTER_MODEL_ASSISTANT",
  "NEXROUTER_FALLBACK_MODEL",
  "NEXROUTER_MODEL_CAPABILITIES",
  "NEXROUTER_PRICING",
  "NEXROUTER_TIMEOUT_MS",
  "NEXROUTER_MAX_RETRIES",
  "AI_REQUEST_DEADLINE_MS",
  "AI_RESERVATION_MARGIN_SECONDS",
  "AI_IDEMPOTENCY_TTL_SECONDS",
  "AI_BUDGET_USER_DAILY_USD",
  "AI_BUDGET_PROJECT_DAILY_USD",
  "AI_QUOTA_USER_DAILY",
  "AI_QUOTA_PROJECT_DAILY",
  "AI_QUOTA_CONCURRENT",
  "AI_MAX_INPUT_CHARS",
  "AI_MAX_OUTPUT_TOKENS_FAST",
  "AI_MAX_OUTPUT_TOKENS_BALANCED",
  "AI_MAX_OUTPUT_TOKENS_REASONING",
  "AI_CONTEXT_MAX_CHARS",
  "HTTP_RATE_LIMIT_AUTH_ACCOUNT_MAX",
  "HTTP_RATE_LIMIT_AUTH_ACCOUNT_WINDOW_SECONDS",
  "HTTP_RATE_LIMIT_AUTH_IP_MAX",
  "HTTP_RATE_LIMIT_AUTH_IP_WINDOW_SECONDS",
  "HTTP_RATE_LIMIT_AI_MAX",
  "HTTP_RATE_LIMIT_AI_WINDOW_SECONDS",
  "HTTP_RATE_LIMIT_PEPPER",
] as const;

/**
 * Validate and return the server environment. Throws
 * EnvironmentValidationError with the names of invalid variables (never their
 * values) so misconfiguration fails fast and loudly.
 */
export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;

  // Validate public vars first so a missing Supabase URL is reported here too.
  getPublicEnv();

  const raw: Record<string, string | undefined> = {};
  for (const key of SERVER_ENV_KEYS) {
    const value = process.env[key];
    // `.env.example` (and common deployment UIs) represent an unset optional
    // variable as an empty string ("KEY="). Freshly copied env files therefore
    // contain blank values for every optional key. Treat blank/whitespace as
    // unset so defaults apply instead of failing validation at request time —
    // while any non-empty invalid value still fails fast.
    raw[key] = typeof value === "string" && value.trim() === "" ? undefined : value;
  }

  const parsed = serverEnvSchema.safeParse(raw);

  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new EnvironmentValidationError(issues);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

/** Test seam: clear the memoized environment between test cases. */
export function resetServerEnvCache(): void {
  cachedEnv = null;
}
