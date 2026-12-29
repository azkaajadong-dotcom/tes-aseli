import type { IdeaAnalysisReviewStatus, IdeaAnalysisType } from "@/types/idea-analysis";
import type { ReviewDecision } from "@/schemas/idea-analysis-review.schema";

/**
 * Domain types for the Phase 4B.4 human review workflow.
 *
 * A review decision is append-only. The analysis' current review state lives
 * on the immutable idea_analyses row (reviewStatus / reviewedBy / reviewedAt)
 * and is only changed together with an audit row in idea_analysis_reviews.
 */

export interface AnalysisReview {
  id: string;
  projectId: string;
  ideaId: string;
  analysisId: string;
  analysisType: IdeaAnalysisType;
  reviewerId: string | null;
  decision: ReviewDecision;
  rationale: string;
  createdAt: string;
}

export interface AnalysisReviewResult {
  review: AnalysisReview;
  /** The analysis row's current review state after applying this review. */
  reviewStatus: IdeaAnalysisReviewStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface AnalysisReviewListResult {
  reviews: AnalysisReview[];
  total: number;
}
