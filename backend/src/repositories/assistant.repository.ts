import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, Json } from "@/types/database";
import type { ProjectAssistantOutput } from "@/prompts/assistant/project-assistant.prompt";
import type { AssistantQuery } from "@/types/assistant";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";


/**
 * Repository for the project assistant query ledger (Phase 4E).
 *
 * Writes go through the SECURITY DEFINER RPC `submit_assistant_query`, which
 * re-checks editor permission and stores an immutable record. Reads are
 * RLS-scoped to project members. No update/delete functions exist.
 */

const QUERY_COLUMNS =
  "id, project_id, idea_id, created_by, prompt_id, prompt_version, model_id, request_group_id, corrected, validation_status, question, output, rejected_citations, context_included, context_truncated, created_at" as const;

function mapQuery(row: Tables<"assistant_queries">): AssistantQuery {
  return {
    id: row.id,
    projectId: row.project_id,
    ideaId: row.idea_id,
    createdBy: row.created_by,
    promptId: row.prompt_id,
    promptVersion: row.prompt_version,
    modelId: row.model_id,
    requestGroupId: row.request_group_id,
    corrected: row.corrected,
    validationStatus: row.validation_status as AssistantQuery["validationStatus"],
    question: row.question,
    output: row.output as unknown as ProjectAssistantOutput,
    rejectedCitations: row.rejected_citations,
    contextIncluded: (row.context_included ?? {}) as Record<string, number>,
    contextTruncated: row.context_truncated,
    createdAt: row.created_at,
  };
}

export interface SubmitAssistantQueryInput {
  projectId: string;
  ideaId: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string;
  corrected: boolean;
  question: string;
  output: ProjectAssistantOutput;
  rejectedCitations: number;
  contextIncluded: Record<string, number>;
  contextTruncated: boolean;
}

export async function submitAssistantQuery(
  supabase: AppSupabaseClient,
  input: SubmitAssistantQueryInput,
): Promise<AssistantQuery> {
  const { data, error } = await supabase.rpc("submit_assistant_query", {
    p_project_id: input.projectId,
    // Nullable SQL args; generated types omit nullability.
    p_idea_id: input.ideaId as string,
    p_prompt_id: input.promptId,
    p_prompt_version: input.promptVersion,
    p_model_id: input.modelId,
    p_request_group_id: input.requestGroupId,
    p_corrected: input.corrected,
    p_question: input.question,
    p_output: input.output as unknown as Json,
    p_rejected_citations: input.rejectedCitations,
    p_context_included: input.contextIncluded as unknown as Json,
    p_context_truncated: input.contextTruncated,
  });

  if (error) throw databaseError("assistant_queries.submit", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw databaseError("assistant_queries.submit", error ?? "no row returned");
  return mapQuery(row as Tables<"assistant_queries">);
}

export async function findAssistantQueryById(
  supabase: AppSupabaseClient,
  projectId: string,
  queryId: string,
): Promise<AssistantQuery | null> {
  const { data, error } = await supabase
    .from("assistant_queries")
    .select(QUERY_COLUMNS)
    .eq("project_id", projectId)
    .eq("id", queryId)
    .maybeSingle();

  if (error) throw databaseError("assistant_queries.find", error);
  return data ? mapQuery(data as Tables<"assistant_queries">) : null;
}

export async function listAssistantQueries(
  supabase: AppSupabaseClient,
  projectId: string,
  query: { page: number; pageSize: number; order: "asc" | "desc" },
): Promise<{ queries: AssistantQuery[]; total: number }> {
  // PGRST103 (offset past the last row) is handled by executePagedQuery as a
  // valid empty page with the accurate total.
  const request = supabase
    .from("assistant_queries")
    .select(QUERY_COLUMNS, { count: "exact" })
    .eq("project_id", projectId)
    .order("created_at", { ascending: query.order === "asc" });

  const { rows, total } = await executePagedQuery<Tables<"assistant_queries">>(
    request,
    query.page,
    query.pageSize,
    "assistant_queries.list",
  );
  return { queries: rows.map(mapQuery), total };
}

