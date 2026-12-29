import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/security/logger";
import { getAiLimits } from "@/lib/nexrouter/config";

/**
 * Atomic, database-backed AI quota reservation.
 *
 * Uses the SECURITY DEFINER function public.consume_ai_quota which acquires
 * advisory transaction locks in a deterministic order (project, then user),
 * so concurrent requests from different users/projects/serverless instances
 * cannot exceed either the per-user or the per-project daily limit and cannot
 * deadlock. The server passes the configured limits (AI_QUOTA_* env) and the
 * reservation lease, which is derived from the bounded request deadline so an
 * active request can never outlive its reservation.
 */

export interface QuotaReservation {
  allowed: boolean;
  reason: string | null;
  reservationId: string | null;
}

export async function consumeQuota(
  supabase: AppSupabaseClient,
  input: {
    userId: string;
    projectId: string | null;
    featureName: string;
    /** Worst-case estimated cost reserved for this logical request (USD). */
    reservedCostUsd: number;
  },
): Promise<QuotaReservation> {
  const limits = getAiLimits();
  const { data, error } = await supabase.rpc("consume_ai_quota", {
    p_user_id: input.userId,
    // Postgres function args are nullable in SQL; generated types omit that.
    p_project_id: input.projectId as string,
    p_feature_name: input.featureName,
    p_user_daily_limit: limits.userDaily,
    p_project_daily_limit: limits.projectDaily,
    p_concurrent_limit: limits.concurrent,
    p_lease_seconds: limits.reservationLeaseSeconds,
    p_reserved_cost_usd: input.reservedCostUsd,
    p_user_daily_budget_usd: limits.userDailyBudgetUsd,
    p_project_daily_budget_usd: limits.projectDailyBudgetUsd,
  });

  if (error) {
    // Fail closed: if quota state cannot be verified, do not spend money.
    logger.error("AI quota check failed", { feature: input.featureName, error });
    throw new AppError("AI_UNAVAILABLE", "AI service is temporarily unavailable");
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new AppError("AI_UNAVAILABLE", "AI service is temporarily unavailable");
  }

  return {
    allowed: Boolean(row.allowed),
    reason: (row.reason as string | null) ?? null,
    reservationId: (row.reservation_id as string | null) ?? null,
  };
}

/**
 * Finalize an in-flight reservation. Only the owning user may complete it and
 * only while it is still in_flight (the DB function returns false otherwise).
 * Best-effort: reservations expire on their own lease, so a finalize failure
 * is logged and does not mask the original request outcome.
 */
export async function completeQuota(
  supabase: AppSupabaseClient,
  reservationId: string,
  status: "completed" | "failed",
  /**
   * Reconciled estimated cost actually consumed (sum of per-attempt estimates).
   * Pass null when the actual cost cannot be determined: the reservation then
   * remains counted at its reserved (worst-case) amount for budget accounting.
   */
  settledCostUsd: number | null = null,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("complete_ai_quota", {
    p_reservation_id: reservationId,
    p_status: status,
    p_settled_cost_usd: settledCostUsd as never,
  });
  if (error) {
    logger.warn("Failed to finalize AI quota reservation", { status, error });
    return false;
  }
  return Boolean(data);
}
