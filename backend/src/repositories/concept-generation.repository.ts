import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import { databaseError } from "@/lib/errors/database";
import { findConceptsByIds } from "@/repositories/concept.repository";
import type { Concept, ConceptGenerationRun } from "@/types/concept";

/**
 * Repository for AI concept generation runs (Phase 4D).
 *
 * Persistence is atomic through the SECURITY DEFINER RPC
 * `persist_concept_generation`, which inserts the immutable
 * concept_generation_runs row AND all generated concepts (origin
 * 'ai_suggestion', status 'draft') in one transaction after re-checking edit
 * permission and same-project / same-idea links. There are no update/delete
 * functions for runs.
 */

const RUN_COLUMNS =
  "id, project_id, idea_id, idea_version_id, created_by, prompt_id, prompt_version, model_id, request_group_id, corrected, validation_status, input_sources, output, created_at" as const;

export interface PersistConceptGenerationInput {
  projectId: string;
  ideaId: string;
  ideaVersionId: string;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string;
  corrected: boolean;
  inputSources: Record<string, unknown>;
  output: unknown;
  concepts: Array<Record<string, unknown>>;
}

export async function persistConceptGeneration(
  supabase: AppSupabaseClient,
  input: PersistConceptGenerationInput,
): Promise<{ runId: string; concepts: Concept[] }> {
  const { data, error } = await supabase.rpc("persist_concept_generation", {
    p_project_id: input.projectId,
    p_idea_id: input.ideaId,
    p_idea_version_id: input.ideaVersionId,
    p_prompt_id: input.promptId,
    p_prompt_version: input.promptVersion,
    p_model_id: input.modelId,
    p_request_group_id: input.requestGroupId,
    p_corrected: input.corrected,
    p_input_sources: input.inputSources as Json,
    p_output: input.output as Json,
    p_concepts: input.concepts as unknown as Json,
  });

  if (error) throw databaseError("concept_generation.persist", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw databaseError("concept_generation.persist", error ?? "no row returned");

  const conceptIds = (row.concept_ids ?? []) as string[];
  const concepts = await findConceptsByIds(supabase, conceptIds);
  // Preserve the generation order returned by the RPC.
  const byId = new Map(concepts.map((c) => [c.id, c]));
  const ordered = conceptIds
    .map((id) => byId.get(id))
    .filter((c): c is Concept => Boolean(c));

  return { runId: row.run_id as string, concepts: ordered };
}

export async function findConceptGenerationRunById(
  supabase: AppSupabaseClient,
  runId: string,
): Promise<ConceptGenerationRun | null> {
  const { data, error } = await supabase
    .from("concept_generation_runs")
    .select(RUN_COLUMNS)
    .eq("id", runId)
    .maybeSingle();

  if (error) throw databaseError("concept_generation.find", error);
  if (!data) return null;
  return {
    id: data.id,
    projectId: data.project_id,
    ideaId: data.idea_id,
    ideaVersionId: data.idea_version_id,
    createdBy: data.created_by,
    promptId: data.prompt_id,
    promptVersion: data.prompt_version,
    modelId: data.model_id,
    requestGroupId: data.request_group_id,
    corrected: data.corrected,
    validationStatus: data.validation_status as ConceptGenerationRun["validationStatus"],
    inputSources: (data.input_sources ?? {}) as Record<string, unknown>,
    output: data.output,
    createdAt: data.created_at,
  };
}
