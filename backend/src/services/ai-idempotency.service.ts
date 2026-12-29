import "server-only";
import { createHash } from "node:crypto";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/security/logger";

/**
 * Database-backed AI idempotency (Phase 4A.5).
 *
 * Backed by public.ai_idempotency_keys and the SECURITY DEFINER functions
 * begin_ai_idempotency / finish_ai_idempotency (migration 0015), so it is
 * safe across serverless instances. Keys are scoped to (user, project, scope,
 * key) and bound to a deterministic hash of the request payload.
 *
 * States returned by beginIdempotentRequest:
 * - "started"      this caller owns the key and must perform the request
 * - "in_progress"  an identical request is still running
 * - "completed"    cached response available (no new provider call)
 * - "conflict"     key was previously used with a different payload
 */

export interface BeginIdempotencyInput {
  userId: string;
  projectId: string | null;
  scope: string;
  key: string;
  requestHash: string;
  leaseSeconds: number;
}

export type IdempotencyState = "started" | "in_progress" | "completed" | "conflict";

export interface BeginIdempotencyResult {
  state: IdempotencyState;
  recordId: string;
  response: unknown;
}

/** Deterministic canonical JSON so identical payloads hash identically. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export function hashRequestPayload(payload: unknown): string {
  return createHash("sha256").update(canonicalJson(payload)).digest("hex");
}

export async function beginIdempotentRequest(
  supabase: AppSupabaseClient,
  input: BeginIdempotencyInput,
): Promise<BeginIdempotencyResult> {
  const { data, error } = await supabase.rpc("begin_ai_idempotency", {
    p_user_id: input.userId,
    p_project_id: input.projectId as string,
    p_scope: input.scope,
    p_key: input.key,
    p_request_hash: input.requestHash,
    p_lease_seconds: input.leaseSeconds,
  });

  if (error) {
    logger.error("AI idempotency begin failed", { scope: input.scope, error });
    throw new AppError("AI_UNAVAILABLE", "AI service is temporarily unavailable");
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new AppError("AI_UNAVAILABLE", "AI service is temporarily unavailable");
  }

  return {
    state: row.state as IdempotencyState,
    recordId: row.record_id as string,
    response: row.response ?? null,
  };
}

export async function finishIdempotentRequest(
  supabase: AppSupabaseClient,
  recordId: string,
  input: {
    status: "completed" | "failed";
    response?: unknown;
    errorCode?: string;
    retentionSeconds: number;
  },
): Promise<boolean> {
  const { data, error } = await supabase.rpc("finish_ai_idempotency", {
    p_record_id: recordId,
    p_status: input.status,
    p_response: (input.response ?? null) as never,
    // SQL args are nullable; generated types omit nullability.
    p_error_code: (input.errorCode ?? null) as string,
    p_retention_seconds: input.retentionSeconds,
  });

  if (error) {
    logger.warn("AI idempotency finish failed", { status: input.status, error });
    return false;
  }
  return Boolean(data);
}
