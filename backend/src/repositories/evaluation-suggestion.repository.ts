import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, Json } from "@/types/database";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";

import type { EvaluationSuggestionOutput } from "@/prompts/evaluations/evaluation-suggestion.prompt";
import type { EvaluationSuggestionRun } from "@/types/evaluation-suggestion";

/**
 * Repository for Phase R3 AI evaluation suggestion runs.
 *
 * Writes go through the SECURITY DEFINER RPC `persist_evaluation_suggestions`
 * (re-checks editor permission and the concept's project); reads are
 * RLS-scoped to project members. No update/delete functions exist for runs.
 */

const RUN_COLUMNS =
  "id, project_id, concept_id, idea_id, created_by, prompt_id, prompt_version, model_id, request_group_id, corrected, validation_status, input_snapshot, output, created_at" as const;

function mapRun(row: Tables<"evaluation_suggestion_runs">): EvaluationSuggestionRun {
  return {
    id: row.id,
    projectId: row.project_id,
    conceptId: row.concept_id,
    ideaId: row.idea_id,
    createdBy: row.created_by,
    promptId: row.prompt_id,
    promptVersion: row.prompt_version,
    modelId: row.model_id,
    requestGroupId: row.request_group_id,
    corrected: row.corrected,
    validationStatus: row.validation_status as EvaluationSuggestionRun["validationStatus"],
    inputSnapshot: (row.input_snapshot ?? {}) as Record<string, unknown>,
    output: row.output as unknown as EvaluationSuggestionOutput,
    createdAt: row.created_at,
  };
}

export interface PersistEvaluationSuggestionsInput {
  projectId: string;
  conceptId: string;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string;
  corrected: boolean;
  inputSnapshot: Record<string, unknown>;
  output: EvaluationSuggestionOutput;
  evaluations: Array<{
    evaluationType: string;
    title: string;
    content: string;
  }>;
}

export async function persistEvaluationSuggestions(
  supabase: AppSupabaseClient,
  input: PersistEvaluationSuggestionsInput,
): Promise<{ runId: string; evaluationIds: string[] }> {
  const { data, error } = await supabase.rpc("persist_evaluation_suggestions", {
    p_project_id: input.projectId,
    p_concept_id: input.conceptId,
    p_prompt_id: input.promptId,
    p_prompt_version: input.promptVersion,
    p_model_id: input.modelId,
    p_request_group_id: input.requestGroupId,
    p_corrected: input.corrected,
    p_input_snapshot: input.inputSnapshot as Json,
    p_output: input.output as unknown as Json,
    p_evaluations: input.evaluations as unknown as Json,
  });

  if (error) throw databaseError("evaluation_suggestion_runs.persist", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw databaseError("evaluation_suggestion_runs.persist", error ?? "no row returned");
  return {
    runId: row.run_id as string,
    evaluationIds: (row.evaluation_ids ?? []) as string[],
  };
}

export async function findEvaluationSuggestionRunById(
  supabase: AppSupabaseClient,
  runId: string,
): Promise<EvaluationSuggestionRun | null> {
  const { data, error } = await supabase
    .from("evaluation_suggestion_runs")
    .select(RUN_COLUMNS)
    .eq("id", runId)
    .maybeSingle();

  if (error) throw databaseError("evaluation_suggestion_runs.find", error);
  return data ? mapRun(data as Tables<"evaluation_suggestion_runs">) : null;
}

export async function listEvaluationSuggestionRuns(
  supabase: AppSupabaseClient,
  conceptId: string,
  query: { page: number; pageSize: number; order: "asc" | "desc" },
): Promise<{ runs: EvaluationSuggestionRun[]; total: number }> {
  const request = supabase
    .from("evaluation_suggestion_runs")
    .select(RUN_COLUMNS, { count: "exact" })
    .eq("concept_id", conceptId)
    .order("created_at", { ascending: query.order === "asc" });

  const { rows, total } = await executePagedQuery<Tables<"evaluation_suggestion_runs">>(
    request,
    query.page,
    query.pageSize,
    "evaluation_suggestion_runs.list",
  );
  return { runs: rows.map(mapRun), total };
}
