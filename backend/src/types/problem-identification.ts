import type { AnalysisRunBase } from "@/types/idea-analysis";
import type { ProblemIdentificationOutput } from "@/prompts/idea/problem-identification.prompt";

/**
 * Domain types for Problem Identification runs (Phase 4B.2).
 *
 * Stored in the shared immutable `idea_analyses` ledger with
 * analysis_type = 'problem_identification', pinned to the exact idea version
 * analysed and marked as an AI suggestion.
 */

export interface ProblemIdentificationAnalysis extends AnalysisRunBase {
  analysisType: "problem_identification";
  output: ProblemIdentificationOutput;
}

export interface ProblemIdentificationListResult {
  analyses: ProblemIdentificationAnalysis[];
  total: number;
}
