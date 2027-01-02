import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors/app-error";
import { getServerEnv } from "@/lib/env/server";
import { logger } from "@/lib/security/logger";

/**
 * Database-backed HTTP rate limiting (Phase P).
 *
 * State lives in public.http_rate_limit_events and is updated atomically by
 * the SECURITY DEFINER function public.consume_http_rate_limit (migration
 * 0036), so limits are shared across every application instance and survive
 * restarts. No in-memory counters are used.
 *
 * Buckets:
 *  - auth_login / auth_register / auth_resend / auth_recovery: keyed by an
 *    HMAC digest of the normalized email (or, for confirmation attempts, the
 *    client IP) — one subject cannot be brute-forced past the limit
 *    regardless of source IP.
 *  - auth_ip: a single per-client-IP ceiling combining login + register.
 *  - ai_invoke: keyed by the verified session user **in the database**
 *    (auth.uid()); the application cannot choose or spoof the subject.
 *
 * Raw IP addresses and email addresses are never stored; only hashes are.
 * A tripped limit returns 429 RATE_LIMITED with a Retry-After header and
 * `details.retryAfterSeconds`. The limiter never replaces project
 * authorization or the AI quota/budget logic (consume_ai_quota).
 */

export type AuthRateLimitAction = "login" | "register" | "resend" | "recovery";

export type RateLimitBucket =
  | "auth_login"
  | "auth_register"
  | "auth_ip"
  | "ai_invoke"
  | "auth_resend"
  | "auth_recovery";

const ACCOUNT_BUCKET: Record<AuthRateLimitAction, RateLimitBucket> = {
  login: "auth_login",
  register: "auth_register",
  resend: "auth_resend",
  recovery: "auth_recovery",
};

/**
 * Deterministic, non-reversible subject digest (domain-separated). When a
 * server-side pepper is configured (HTTP_RATE_LIMIT_PEPPER, else
 * SUPABASE_SERVICE_ROLE_KEY) the digest is an HMAC so client IP/email hashes
 * cannot be computed offline by calling the RPC directly with a guessed value.
 */
/**
 * Per-process random fallback key, generated lazily only when neither
 * HTTP_RATE_LIMIT_PEPPER nor SUPABASE_SERVICE_ROLE_KEY is configured.
 *
 * Why: the digest is a subject identifier stored in a table that anon can
 * write to through the RPC. With an unkeyed SHA-256 of public inputs (email,
 * IP) anyone could compute a victim's digest from the published construction
 * and fill that bucket directly (targeted login lockout / rate-limit DoS).
 * A random per-process secret makes the digest unguessable. The trade-off is
 * documented: without a configured shared secret the buckets are per-instance
 * (limits are enforced independently by each instance); configure
 * HTTP_RATE_LIMIT_PEPPER or SUPABASE_SERVICE_ROLE_KEY for shared limits.
 */
let ephemeralPepper: string | null = null;
let ephemeralPepperWarned = false;

function resolvePepper(): string {
  const configured =
    (process.env.HTTP_RATE_LIMIT_PEPPER ?? "").trim() ||
    (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (configured) return configured;
  if (!ephemeralPepper) {
    ephemeralPepper = randomBytes(32).toString("hex");
  }
  if (!ephemeralPepperWarned && process.env.NODE_ENV === "production") {
    ephemeralPepperWarned = true;
    logger.warn(
      "HTTP_RATE_LIMIT_PEPPER is not configured; rate-limit subjects use a per-instance random key (limits are not shared across instances).",
    );
  }
  return ephemeralPepper;
}

export function hashRateLimitSubject(...parts: string[]): string {
  const payload = ["karsavena-rate-limit-v1", ...parts].join("\u0000");
  // Always HMAC with a server-side secret (configured pepper, else the
  // service-role key, else a per-process random key). Blank values (the
  // `KEY=` placeholder in .env.example) must fall back, not act as an empty
  // HMAC key.
  return createHmac("sha256", resolvePepper()).update(payload).digest("hex");
}

function normalizeIp(value: string): string {
  let v = value.trim().toLowerCase();
  if (v.startsWith("::ffff:")) v = v.slice(7);
  return v.slice(0, 64);
}

/**
 * Resolve the client IP from proxy headers. Next.js fills x-forwarded-for
 * from the socket address when the header is absent; a trusted deployment
 * proxy (e.g. Vercel) overwrites it with the real client IP. The left-most
 * entry is the originating client.
 */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return normalizeIp(first);
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp && realIp.trim()) return normalizeIp(realIp);
  return "unknown";
}

function rateLimitedError(retryAfterSeconds: number): AppError {
  const retry = Math.max(1, Math.ceil(retryAfterSeconds));
  return new AppError("RATE_LIMITED", "Too many requests. Please try again later.", {
    headers: { "Retry-After": String(retry) },
    details: { retryAfterSeconds: retry },
  });
}

interface BucketDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Buckets added by migration 0042 → equivalent buckets that exist in the
 * pre-0042 database. The rate-limit subject already includes the action
 * ("auth-account:<action>:<email>" / "auth-recovery-ip:<ip>"), so a fallback
 * bucket cannot be shared or drained by a different action/limit: it only
 * changes which allowed bucket name holds the same, still-isolated counter.
 */
const LEGACY_BUCKET: Partial<Record<RateLimitBucket, RateLimitBucket>> = {
  auth_resend: "auth_register",
  auth_recovery: "auth_ip",
};

function isInvalidBucketError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const record = error as { message?: unknown; code?: unknown };
  return (
    typeof record.message === "string" &&
    /invalid rate limit bucket/i.test(record.message)
  );
}

let warnedLegacyBucket = false;

async function consumeBucket(
  supabase: AppSupabaseClient,
  bucket: RateLimitBucket,
  subject: string,
  limit: number,
  windowSeconds: number,
  unavailable: () => AppError,
): Promise<BucketDecision> {
  const call = (name: RateLimitBucket) =>
    supabase.rpc("consume_http_rate_limit", {
      p_bucket: name,
      p_subject: subject,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });

  let { data, error } = await call(bucket);

  // Migration 0042 (auth_resend / auth_recovery buckets) may not be applied
  // yet — e.g. a backend deployed ahead of the migration. Fall back to an
  // existing bucket with the same subject-scoped counter instead of failing
  // every request; limits are identical.
  const legacy = LEGACY_BUCKET[bucket];
  if (error && legacy && isInvalidBucketError(error)) {
    if (!warnedLegacyBucket) {
      warnedLegacyBucket = true;
      logger.warn(
        "Rate-limit buckets auth_resend/auth_recovery are not available yet; using legacy bucket names until migration 0042 is applied.",
      );
    }
    ({ data, error } = await call(legacy));
  }

  if (error) {
    // Fail closed: if the limiter cannot be evaluated, the request is not
    // allowed to proceed uncontrolled.
    logger.error("HTTP rate limit check failed", { bucket, error });
    throw unavailable();
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    logger.error("HTTP rate limit returned no row", { bucket });
    throw unavailable();
  }

  return {
    allowed: Boolean(row.allowed),
    retryAfterSeconds: Number(row.retry_after_seconds ?? 0),
  };
}

function authUnavailable(): AppError {
  return new AppError("AUTH_UNAVAILABLE", "Authentication service is temporarily unavailable");
}

/**
 * Per-client-IP ceiling shared by login + registration. Runs before the
 * request body is parsed so malformed requests still count toward the ceiling.
 * Throws 429 RATE_LIMITED (with Retry-After) when the ceiling is reached.
 */
export async function enforceAuthIpRateLimit(
  supabase: AppSupabaseClient,
  request: Request,
): Promise<void> {
  const env = getServerEnv();
  const ip = getClientIp(request);
  const decision = await consumeBucket(
    supabase,
    "auth_ip",
    hashRateLimitSubject("auth-ip", ip),
    env.HTTP_RATE_LIMIT_AUTH_IP_MAX,
    env.HTTP_RATE_LIMIT_AUTH_IP_WINDOW_SECONDS,
    authUnavailable,
  );
  if (!decision.allowed) throw rateLimitedError(decision.retryAfterSeconds);
}

/**
 * Per-(email, action) account bucket, independent of source IP: one account
 * cannot be brute-forced past the limit by rotating IPs. Runs after body
 * validation and before any credential check.
 */
export async function enforceAuthAccountRateLimit(
  supabase: AppSupabaseClient,
  input: { action: AuthRateLimitAction; email: string },
): Promise<void> {
  const env = getServerEnv();
  const emailKey = input.email.trim().toLowerCase();
  const decision = await consumeBucket(
    supabase,
    ACCOUNT_BUCKET[input.action],
    hashRateLimitSubject("auth-account", input.action, emailKey),
    env.HTTP_RATE_LIMIT_AUTH_ACCOUNT_MAX,
    env.HTTP_RATE_LIMIT_AUTH_ACCOUNT_WINDOW_SECONDS,
    authUnavailable,
  );
  if (!decision.allowed) throw rateLimitedError(decision.retryAfterSeconds);
}

/**
 * Per-client-IP bucket for anonymous confirmation-link attempts (confirm
 * route) — bounds guessing of single-use token hashes. Uses the dedicated
 * auth_recovery bucket so confirmation attempts do not consume the login +
 * register IP ceiling.
 */
export async function enforceAuthRecoveryIpRateLimit(
  supabase: AppSupabaseClient,
  request: Request,
): Promise<void> {
  const env = getServerEnv();
  const ip = getClientIp(request);
  const decision = await consumeBucket(
    supabase,
    "auth_recovery",
    hashRateLimitSubject("auth-recovery-ip", ip),
    env.HTTP_RATE_LIMIT_AUTH_ACCOUNT_MAX,
    env.HTTP_RATE_LIMIT_AUTH_ACCOUNT_WINDOW_SECONDS,
    authUnavailable,
  );
  if (!decision.allowed) throw rateLimitedError(decision.retryAfterSeconds);
}

/**
 * Enforce the per-user AI invocation rate limit. Must be called with the
 * caller's authenticated Supabase client: the database derives the bucket
 * subject from auth.uid(), so users cannot affect each other's buckets and an
 * anonymous client is rejected by the database function.
 */
export async function enforceAiRateLimit(supabase: AppSupabaseClient): Promise<void> {
  const env = getServerEnv();
  const unavailable = () =>
    new AppError("INTERNAL_ERROR", "Service is temporarily unavailable");

  const decision = await consumeBucket(
    supabase,
    "ai_invoke",
    hashRateLimitSubject("ai-invoke", "session"),
    env.HTTP_RATE_LIMIT_AI_MAX,
    env.HTTP_RATE_LIMIT_AI_WINDOW_SECONDS,
    unavailable,
  );
  if (!decision.allowed) throw rateLimitedError(decision.retryAfterSeconds);
}
