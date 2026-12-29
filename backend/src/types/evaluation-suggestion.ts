import type { EvaluationSuggestionOutput } from "@/prompts/evaluations/evaluation-suggestion.prompt";
import type { Evaluation } from "@/types/evaluation";

/**
 * Domain types for Phase R3 — AI evaluation suggestions.
 *
 * An evaluation suggestion run is an immutable ledger row; the suggestions
 * themselves are persisted as `evaluations` rows with
 * data_classification = 'ai_prediction' and source_model set. They are AI
 * predictions, never verified facts or evidence.
 */

export interface EvaluationSuggestionRun {
  id: string;
  projectId: string;
  conceptId: string;
  ideaId: string | null;
  createdBy: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: "schema_validated";
  inputSnapshot: Record<string, unknown>;
  output: EvaluationSuggestionOutput;
  createdAt: string;
}

export interface SuggestEvaluationsResult {
  run: EvaluationSuggestionRun;
  /** Persisted AI-prediction evaluations (dataClassification = 'ai_prediction'). */
  evaluations: Evaluation[];
  replay: boolean;
  corrected: boolean;
}

export interface EvaluationSuggestionRunListResult {
  runs: EvaluationSuggestionRun[];
  total: number;
}
