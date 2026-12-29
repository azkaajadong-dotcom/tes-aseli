import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound } from "@/lib/errors/app-error";
import {
  listAnalysisReviews,
  recordAnalysisReview,
} from "@/repositories/idea-analysis-review.repository";
import { findAnalysisRunById } from "@/repositories/idea-analysis.repository";
import type {
  ListAnalysisReviewsQuery,
  ReviewAnalysisInput,
} from "@/schemas/idea-analysis-review.schema";
import type { IdeaAnalysisReviewStatus } from "@/types/idea-analysis";
import type {
  AnalysisReviewListResult,
  AnalysisReviewResult,
} from "@/types/idea-analysis-review";

/**
 * AI review workflow service (Phase 4B.4).
 *
 * A human reviewer with `content:write` (owner/admin/editor) records one of
 * three decisions against an immutable AI analysis run:
 *   accepted            -> review_status 'accepted', lineage node approved
 *   rejected            -> review_status 'rejected', lineage node rejected
 *   revision_requested  -> review_status 'revised', lineage node back to pending
 *
 * The original analysis output is never modified; the decision is appended to
 * idea_analysis_reviews and mirrored onto the analysis' review columns by the
 * SECURITY DEFINER RPC `review_idea_analysis` (which also re-checks project
 * edit permission). Requesting a revision never mutates the run: a revised
 * version is a new immutable analysis run pinned to the same idea version.
 */

const DECISION_TO_STATUS: Record<
  ReviewAnalysisInput["decision"],
  IdeaAnalysisReviewStatus
> = {
  accepted: "accepted",
  rejected: "rejected",
  revision_requested: "revised",
};

export async function reviewAnalysis(
  supabase: AppSupabaseClient,
  user: User,
  analysisId: string,
  input: ReviewAnalysisInput,
): Promise<AnalysisReviewResult> {
  // Resolve the analysis (any type) through RLS, then authorize the caller
  // against its real project. Non-members get 404 (no existence leak).
  const analysis = await findAnalysisRunById(supabase, analysisId);
  if (!analysis) throw notFound("Analysis");
  await requireProjectPermission(supabase, user, analysis.projectId, "content:write");

  const review = await recordAnalysisReview(supabase, {
    analysisId,
    decision: input.decision,
    rationale: input.rationale,
  });

  return {
    review,
    reviewStatus: DECISION_TO_STATUS[input.decision],
    reviewedBy: user.id,
    reviewedAt: review.createdAt,
  };
}

export async function listReviewsForAnalysis(
  supabase: AppSupabaseClient,
  user: User,
  analysisId: string,
  query: ListAnalysisReviewsQuery,
): Promise<AnalysisReviewListResult> {
  const analysis = await findAnalysisRunById(supabase, analysisId);
  if (!analysis) throw notFound("Analysis");
  await requireProjectPermission(supabase, user, analysis.projectId, "content:read");
  return listAnalysisReviews(supabase, analysisId, query);
}
