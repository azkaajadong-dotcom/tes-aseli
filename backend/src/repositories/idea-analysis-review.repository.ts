import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import type { IdeaAnalysisType } from "@/types/idea-analysis";
import type { ReviewDecision } from "@/schemas/idea-analysis-review.schema";
import type { AnalysisReview } from "@/types/idea-analysis-review";
import type { ListAnalysisReviewsQuery } from "@/schemas/idea-analysis-review.schema";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";


/**
 * Append-only AI review repository (Phase 4B.4).
 *
 * Review state lives on the immutable idea_analyses row and is changed only
 * atomically by the SECURITY DEFINER RPC `review_idea_analysis`, which also
 * appends the audit row. This repository reads the audit trail and calls the
 * RPC; there are no update functions on idea_analysis_reviews.
 */

const REVIEW_COLUMNS =
  "id, project_id, idea_id, analysis_id, analysis_type, reviewer_id, decision, rationale, created_at" as const;

function mapReview(row: Tables<"idea_analysis_reviews">): AnalysisReview {
  return {
    id: row.id,
    projectId: row.project_id,
    ideaId: row.idea_id,
    analysisId: row.analysis_id,
    analysisType: row.analysis_type as IdeaAnalysisType,
    reviewerId: row.reviewer_id,
    decision: row.decision as ReviewDecision,
    rationale: row.rationale,
    createdAt: row.created_at,
  };
}

/**
 * Record a review decision atomically: updates the analysis' current review
 * state and appends the audit row in one SECURITY DEFINER transaction. The
 * database verifies the caller is an editor of the analysis' project.
 */
export async function recordAnalysisReview(
  supabase: AppSupabaseClient,
  input: { analysisId: string; decision: ReviewDecision; rationale: string },
): Promise<AnalysisReview> {
  const { data, error } = await supabase.rpc("review_idea_analysis", {
    p_analysis_id: input.analysisId,
    p_decision: input.decision,
    p_rationale: input.rationale,
  });

  if (error) throw databaseError("idea_analysis_reviews.review", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw databaseError("idea_analysis_reviews.review", error ?? "no row returned");
  return mapReview(row as Tables<"idea_analysis_reviews">);
}

export async function listAnalysisReviews(
  supabase: AppSupabaseClient,
  analysisId: string,
  query: ListAnalysisReviewsQuery,
): Promise<{ reviews: AnalysisReview[]; total: number }> {
  const request = supabase
    .from("idea_analysis_reviews")
    .select(REVIEW_COLUMNS, { count: "exact" })
    .eq("analysis_id", analysisId)
    .order("created_at", { ascending: query.order === "asc" });

  const { rows, total } = await executePagedQuery<Tables<"idea_analysis_reviews">>(
    request,
    query.page,
    query.pageSize,
    "idea_analysis_reviews.list",
  );
  return { reviews: rows.map(mapReview), total };
}
