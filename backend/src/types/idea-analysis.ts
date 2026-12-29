import type { IdeaAnalysisOutput } from "@/prompts/idea/idea-analysis.prompt";

/**
 * Domain types for immutable AI analysis runs stored in `idea_analyses`.
 *
 * Every run is an AI-generated suggestion (origin = 'ai_suggestion'), pinned
 * to the exact immutable idea version it analysed, and starts unreviewed.
 * Human acceptance/rejection is a later workflow.
 *
 * Phase 4B.2 added `problem_identification` and Phase 4B.3 added `idea_dna`
 * as further analysis types in the same ledger; shared fields live in
 * `AnalysisRunBase` and each type narrows `analysisType` + its typed `output`.
 */

export type IdeaAnalysisReviewStatus =
  | "unreviewed"
  | "accepted"
  | "rejected"
  | "revised";

/** Persisted analysis types (mirrors the idea_analyses.analysis_type CHECK). */
export type IdeaAnalysisType =
  | "idea_analysis"
  | "problem_identification"
  | "idea_dna";

/** Only schema-validated outputs are ever persisted. */
export type IdeaAnalysisValidationStatus = "schema_validated";

/** Fields shared by every persisted analysis run (all analysis types). */
export interface AnalysisRunBase {
  id: string;
  projectId: string;
  ideaId: string;
  ideaVersionId: string;
  ideaVersionNumber: number | null;
  createdBy: string | null;
  analysisType: IdeaAnalysisType;
  origin: "ai_suggestion";
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: IdeaAnalysisValidationStatus;
  reviewStatus: IdeaAnalysisReviewStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

/** One immutable idea-analysis run (analysis_type = 'idea_analysis'). */
export interface IdeaAnalysis extends AnalysisRunBase {
  analysisType: "idea_analysis";
  output: IdeaAnalysisOutput;
}

export interface IdeaAnalysisListResult {
  analyses: IdeaAnalysis[];
  total: number;
}
