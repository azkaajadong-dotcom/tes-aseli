import type { AnalysisRunBase } from "@/types/idea-analysis";
import type { IdeaDnaOutput } from "@/prompts/idea/idea-dna.prompt";

/**
 * Domain types for Idea DNA runs (Phase 4B.3).
 *
 * Stored in the shared immutable `idea_analyses` ledger with
 * analysis_type = 'idea_dna', pinned to the exact idea version analysed and
 * marked as an AI suggestion.
 */

export interface IdeaDnaAnalysis extends AnalysisRunBase {
  analysisType: "idea_dna";
  output: IdeaDnaOutput;
}

export interface IdeaDnaListResult {
  analyses: IdeaDnaAnalysis[];
  total: number;
}
