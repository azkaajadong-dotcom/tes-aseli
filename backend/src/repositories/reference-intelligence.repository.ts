import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, Json } from "@/types/database";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";

import type {
  ElementTransformationRun,
  ReferenceDiscoveryRun,
  ReferenceDiscoveryRunSummary,
  ReferenceExtraction,
  ReferenceSuggestion,
} from "@/types/reference-intelligence";
import type { ElementExtractionOutput } from "@/prompts/references/element-extraction.prompt";
import type { ReferenceDiscoveryOutput } from "@/prompts/references/reference-discovery.prompt";
import type { TransformationOpportunityOutput } from "@/prompts/references/transformation-opportunity.prompt";

/**
 * Repository for Phase 4C reference intelligence ledgers.
 *
 * Writes go through the SECURITY DEFINER RPCs (persist_reference_extraction,
 * persist_reference_suggestions, persist_element_transformation_run) which
 * re-check editor permission and same-project links. Reads are RLS-scoped to
 * project members. No update/delete functions exist for the ledgers.
 */

const EXTRACTION_COLUMNS =
  "id, project_id, reference_id, created_by, prompt_id, prompt_version, model_id, request_group_id, corrected, validation_status, input_source, input_snapshot, extracted_count, rejected_count, output, created_at" as const;

const DISCOVERY_RUN_COLUMNS =
  "id, project_id, idea_id, created_by, prompt_id, prompt_version, model_id, request_group_id, corrected, validation_status, input_snapshot, output, created_at" as const;

const SUGGESTION_COLUMNS =
  "id, project_id, idea_id, created_by, discovery_run_id, title, source_type, relevance_explanation, search_keywords, what_to_look_for, verification_steps, output, created_at" as const;

const TRANSFORMATION_RUN_COLUMNS =
  "id, project_id, element_id, created_by, prompt_id, prompt_version, model_id, request_group_id, corrected, validation_status, origin, input_snapshot, output, created_at" as const;

function mapExtraction(row: Tables<"reference_extractions">): ReferenceExtraction {
  return {
    id: row.id,
    projectId: row.project_id,
    referenceId: row.reference_id,
    createdBy: row.created_by,
    promptId: row.prompt_id,
    promptVersion: row.prompt_version,
    modelId: row.model_id,
    requestGroupId: row.request_group_id,
    corrected: row.corrected,
    validationStatus: row.validation_status as ReferenceExtraction["validationStatus"],
    inputSource: row.input_source as ReferenceExtraction["inputSource"],
    inputSnapshot: (row.input_snapshot ?? {}) as Record<string, unknown>,
    extractedCount: row.extracted_count,
    rejectedCount: row.rejected_count,
    output: row.output as unknown as ElementExtractionOutput,
    createdAt: row.created_at,
  };
}

function mapDiscoveryRun(row: Tables<"reference_discovery_runs">): ReferenceDiscoveryRun {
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
    validationStatus: row.validation_status as ReferenceDiscoveryRun["validationStatus"],
    inputSnapshot: (row.input_snapshot ?? {}) as Record<string, unknown>,
    output: row.output as unknown as ReferenceDiscoveryOutput,
    createdAt: row.created_at,
  };
}

function mapSuggestion(row: Tables<"reference_suggestions">): ReferenceSuggestion {
  return {
    id: row.id,
    projectId: row.project_id,
    ideaId: row.idea_id,
    createdBy: row.created_by,
    discoveryRunId: row.discovery_run_id,
    title: row.title,
    sourceType: row.source_type,
    relevanceExplanation: row.relevance_explanation,
    searchKeywords: (row.search_keywords ?? []) as unknown as string[],
    whatToLookFor: row.what_to_look_for,
    verificationSteps: (row.verification_steps ?? []) as unknown as string[],
    createdAt: row.created_at,
  };
}

function mapTransformationRun(row: Tables<"element_transformation_runs">): ElementTransformationRun {
  return {
    id: row.id,
    projectId: row.project_id,
    elementId: row.element_id,
    createdBy: row.created_by,
    promptId: row.prompt_id,
    promptVersion: row.prompt_version,
    modelId: row.model_id,
    requestGroupId: row.request_group_id,
    corrected: row.corrected,
    validationStatus: row.validation_status as ElementTransformationRun["validationStatus"],
    origin: "ai_suggestion",
    inputSnapshot: (row.input_snapshot ?? {}) as Record<string, unknown>,
    output: row.output as unknown as TransformationOpportunityOutput,
    createdAt: row.created_at,
  };
}

export interface PersistReferenceExtractionInput {
  projectId: string;
  referenceId: string;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string;
  corrected: boolean;
  inputSource: "user_text" | "reference_summary";
  inputSnapshot: Record<string, unknown>;
  output: ElementExtractionOutput;
  elements: Array<{
    label: string;
    elementType: string;
    content: string;
    rationale: string;
    sourceExcerpt: string;
  }>;
  rejectedCount: number;
}

export async function persistReferenceExtraction(
  supabase: AppSupabaseClient,
  input: PersistReferenceExtractionInput,
): Promise<{ runId: string; elementIds: string[] }> {
  const { data, error } = await supabase.rpc("persist_reference_extraction", {
    p_project_id: input.projectId,
    p_reference_id: input.referenceId,
    p_prompt_id: input.promptId,
    p_prompt_version: input.promptVersion,
    p_model_id: input.modelId,
    p_request_group_id: input.requestGroupId,
    p_corrected: input.corrected,
    p_input_source: input.inputSource,
    p_input_snapshot: input.inputSnapshot as Json,
    p_output: input.output as unknown as Json,
    p_elements: input.elements as unknown as Json,
    p_rejected_count: input.rejectedCount,
  });

  if (error) throw databaseError("reference_extractions.persist", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw databaseError("reference_extractions.persist", error ?? "no row returned");
  return { runId: row.run_id as string, elementIds: (row.element_ids ?? []) as string[] };
}

export async function findReferenceExtractionById(
  supabase: AppSupabaseClient,
  referenceId: string,
  extractionId: string,
): Promise<ReferenceExtraction | null> {
  const { data, error } = await supabase
    .from("reference_extractions")
    .select(EXTRACTION_COLUMNS)
    .eq("reference_id", referenceId)
    .eq("id", extractionId)
    .maybeSingle();

  if (error) throw databaseError("reference_extractions.find", error);
  return data ? mapExtraction(data as Tables<"reference_extractions">) : null;
}

export async function listReferenceExtractions(
  supabase: AppSupabaseClient,
  referenceId: string,
  query: { page: number; pageSize: number; order: "asc" | "desc" },
): Promise<{ extractions: ReferenceExtraction[]; total: number }> {
  const request = supabase
    .from("reference_extractions")
    .select(EXTRACTION_COLUMNS, { count: "exact" })
    .eq("reference_id", referenceId)
    .order("created_at", { ascending: query.order === "asc" });

  const { rows, total } = await executePagedQuery<Tables<"reference_extractions">>(
    request,
    query.page,
    query.pageSize,
    "reference_extractions.list",
  );
  return { extractions: rows.map(mapExtraction), total };
}

export interface PersistReferenceSuggestionsInput {
  projectId: string;
  ideaId: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string;
  corrected: boolean;
  inputSnapshot: Record<string, unknown>;
  output: ReferenceDiscoveryOutput;
  suggestions: Array<{
    title: string;
    sourceType: string;
    relevanceExplanation: string;
    searchKeywords: string[];
    whatToLookFor: string;
    verificationSteps: string[];
  }>;
}

export async function persistReferenceSuggestions(
  supabase: AppSupabaseClient,
  input: PersistReferenceSuggestionsInput,
): Promise<{ runId: string; suggestionIds: string[] }> {
  const { data, error } = await supabase.rpc("persist_reference_suggestions", {
    p_project_id: input.projectId,
    // Nullable SQL arg; generated types omit nullability.
    p_idea_id: input.ideaId as string,
    p_prompt_id: input.promptId,
    p_prompt_version: input.promptVersion,
    p_model_id: input.modelId,
    p_request_group_id: input.requestGroupId,
    p_corrected: input.corrected,
    p_input_snapshot: input.inputSnapshot as Json,
    p_output: input.output as unknown as Json,
    p_suggestions: input.suggestions as unknown as Json,
  });

  if (error) throw databaseError("reference_suggestions.persist", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw databaseError("reference_suggestions.persist", error ?? "no row returned");
  return {
    runId: row.run_id as string,
    suggestionIds: (row.suggestion_ids ?? []) as string[],
  };
}

export async function findReferenceDiscoveryRunById(
  supabase: AppSupabaseClient,
  runId: string,
): Promise<ReferenceDiscoveryRun | null> {
  const { data, error } = await supabase
    .from("reference_discovery_runs")
    .select(DISCOVERY_RUN_COLUMNS)
    .eq("id", runId)
    .maybeSingle();

  if (error) throw databaseError("reference_discovery_runs.find", error);
  return data ? mapDiscoveryRun(data as Tables<"reference_discovery_runs">) : null;
}

export async function listReferenceSuggestions(
  supabase: AppSupabaseClient,
  projectId: string,
  query: {
    page: number;
    pageSize: number;
    order: "asc" | "desc";
    ideaId?: string;
    discoveryRunId?: string;
  },
): Promise<{ suggestions: ReferenceSuggestion[]; total: number }> {
  let request = supabase
    .from("reference_suggestions")
    .select(SUGGESTION_COLUMNS, { count: "exact" })
    .eq("project_id", projectId);

  if (query.ideaId) request = request.eq("idea_id", query.ideaId);
  if (query.discoveryRunId) request = request.eq("discovery_run_id", query.discoveryRunId);

  const { rows, total } = await executePagedQuery<Tables<"reference_suggestions">>(
    request.order("created_at", { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "reference_suggestions.list",
  );
  return { suggestions: rows.map(mapSuggestion), total };
}

/** Keyset-paginated per-run suggestion counts (newest run first). */
export async function listReferenceDiscoveryRunSummaries(
  supabase: AppSupabaseClient,
  projectId: string,
  query: {
    limit: number;
    order: "asc" | "desc";
    cursor?: { createdAt: string; id: string };
  },
): Promise<{ runs: ReferenceDiscoveryRunSummary[]; hasMore: boolean }> {
  const ascending = query.order === "asc";
  let request = supabase
    .from("reference_discovery_runs")
    .select(DISCOVERY_RUN_COLUMNS)
    .eq("project_id", projectId);

  if (query.cursor) {
    // Keyset pagination over (created_at, id) so runs recorded in the same
    // transaction (equal created_at) are still paged exactly once.
    const op = ascending ? "gt" : "lt";
    request = request.or(
      `created_at.${op}.${query.cursor.createdAt},and(created_at.eq.${query.cursor.createdAt},id.${op}.${query.cursor.id})`,
    );
  }

  const { data, error } = await request
    .order("created_at", { ascending })
    .order("id", { ascending })
    .limit(query.limit + 1);
  if (error) throw databaseError("reference_discovery_runs.list", error);

  const rows = ((data ?? []) as Tables<"reference_discovery_runs">[]).map(mapDiscoveryRun);
  const hasMore = rows.length > query.limit;
  const pageRows = hasMore ? rows.slice(0, query.limit) : rows;

  // One grouped count query for the returned runs (no per-run round trip).
  const counts = new Map<string, number>();
  if (pageRows.length > 0) {
    const { data: countRows, error: countError } = await supabase
      .from("reference_suggestions")
      .select("discovery_run_id")
      .eq("project_id", projectId)
      .in(
        "discovery_run_id",
        pageRows.map((row) => row.id),
      );
    if (countError) throw databaseError("reference_suggestions.count_by_run", countError);
    for (const row of (countRows ?? []) as Array<{ discovery_run_id: string }>) {
      counts.set(row.discovery_run_id, (counts.get(row.discovery_run_id) ?? 0) + 1);
    }
  }

  return {
    runs: pageRows.map((run) => {
      const snapshot = run.inputSnapshot;
      return {
        id: run.id,
        ideaId: run.ideaId,
        discoveryRunId: run.id,
        createdAt: run.createdAt,
        searchKeywords: Array.isArray(snapshot.searchKeywords)
          ? (snapshot.searchKeywords as string[])
          : [],
        instructions:
          typeof snapshot.instructions === "string" ? snapshot.instructions : null,
        requestedCount:
          typeof snapshot.count === "number" ? snapshot.count : null,
        suggestionCount: counts.get(run.id) ?? 0,
      };
    }),
    hasMore,
  };
}

export async function findReferenceSuggestionsByIds(
  supabase: AppSupabaseClient,
  ids: string[],
): Promise<ReferenceSuggestion[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from("reference_suggestions")
    .select(SUGGESTION_COLUMNS)
    .in("id", ids);

  if (error) throw databaseError("reference_suggestions.find_many", error);
  const rows = ((data ?? []) as Tables<"reference_suggestions">[]).map(mapSuggestion);
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)).filter((row): row is ReferenceSuggestion => Boolean(row));
}

export interface PersistElementTransformationRunInput {
  projectId: string;
  elementId: string;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string;
  corrected: boolean;
  inputSnapshot: Record<string, unknown>;
  output: TransformationOpportunityOutput;
}

export async function persistElementTransformationRun(
  supabase: AppSupabaseClient,
  input: PersistElementTransformationRunInput,
): Promise<{ runId: string }> {
  const { data, error } = await supabase.rpc("persist_element_transformation_run", {
    p_project_id: input.projectId,
    p_element_id: input.elementId,
    p_prompt_id: input.promptId,
    p_prompt_version: input.promptVersion,
    p_model_id: input.modelId,
    p_request_group_id: input.requestGroupId,
    p_corrected: input.corrected,
    p_input_snapshot: input.inputSnapshot as Json,
    p_output: input.output as unknown as Json,
  });

  if (error) throw databaseError("element_transformation_runs.persist", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw databaseError("element_transformation_runs.persist", error ?? "no row returned");
  return { runId: row.run_id as string };
}

export async function findElementTransformationRunById(
  supabase: AppSupabaseClient,
  elementId: string,
  runId: string,
): Promise<ElementTransformationRun | null> {
  const { data, error } = await supabase
    .from("element_transformation_runs")
    .select(TRANSFORMATION_RUN_COLUMNS)
    .eq("element_id", elementId)
    .eq("id", runId)
    .maybeSingle();

  if (error) throw databaseError("element_transformation_runs.find", error);
  return data ? mapTransformationRun(data as Tables<"element_transformation_runs">) : null;
}

export async function listElementTransformationRuns(
  supabase: AppSupabaseClient,
  elementId: string,
  query: { page: number; pageSize: number; order: "asc" | "desc" },
): Promise<{ runs: ElementTransformationRun[]; total: number }> {
  const request = supabase
    .from("element_transformation_runs")
    .select(TRANSFORMATION_RUN_COLUMNS, { count: "exact" })
    .eq("element_id", elementId)
    .order("created_at", { ascending: query.order === "asc" });

  const { rows, total } = await executePagedQuery<Tables<"element_transformation_runs">>(
    request,
    query.page,
    query.pageSize,
    "element_transformation_runs.list",
  );
  return { runs: rows.map(mapTransformationRun), total };
}
