import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, TablesInsert, Json } from "@/types/database";
import type {
  AnalysisRunBase,
  IdeaAnalysis,
  IdeaAnalysisReviewStatus,
  IdeaAnalysisType,
  IdeaAnalysisValidationStatus,
} from "@/types/idea-analysis";
import type { IdeaAnalysisOutput } from "@/prompts/idea/idea-analysis.prompt";
import type { ProblemIdentificationOutput } from "@/prompts/idea/problem-identification.prompt";
import type { ProblemIdentificationAnalysis } from "@/types/problem-identification";
import type { IdeaDnaOutput } from "@/prompts/idea/idea-dna.prompt";
import type { IdeaDnaAnalysis } from "@/types/idea-dna";
import type { ListIdeaAnalysesQuery } from "@/schemas/idea-analysis.schema";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";


/**
 * Immutable AI analysis-run repository (shared `idea_analyses` ledger).
 *
 * Phase 4B.1 introduced `idea_analyses` for idea analysis. Phase 4B.2 reuses
 * the same ledger for Problem Identification runs (analysis_type =
 * 'problem_identification'); every row is immutable and pinned to the exact
 * idea version analysed.
 *
 * Writes use the caller's authenticated Supabase client: the RLS insert
 * policy requires `can_edit_project(project_id)` and `created_by = auth.uid()`.
 * The database compensates: `idea_analyses_validate` checks same-project /
 * same-idea links, `idea_analyses_protect_mutation` makes rows immutable, and
 * `idea_analyses_record_lineage` records the traceability chain atomically in
 * the same insert. There are deliberately no update/delete functions.
 */

const ANALYSIS_COLUMNS =
  "id, project_id, idea_id, idea_version_id, created_by, analysis_type, origin, output, prompt_id, prompt_version, model_id, request_group_id, corrected, validation_status, review_status, reviewed_by, reviewed_at, created_at, idea_versions!idea_analyses_idea_version_id_fkey(version_number)";

type AnalysisRow = Tables<"idea_analyses"> & {
  idea_versions: { version_number: number } | null;
};

function mapAnalysisBase(row: AnalysisRow): AnalysisRunBase {
  return {
    id: row.id,
    projectId: row.project_id,
    ideaId: row.idea_id,
    ideaVersionId: row.idea_version_id,
    ideaVersionNumber: row.idea_versions?.version_number ?? null,
    createdBy: row.created_by,
    analysisType: row.analysis_type as IdeaAnalysisType,
    origin: row.origin as IdeaAnalysis["origin"],
    promptId: row.prompt_id,
    promptVersion: row.prompt_version,
    modelId: row.model_id,
    requestGroupId: row.request_group_id,
    corrected: row.corrected,
    validationStatus: row.validation_status as IdeaAnalysisValidationStatus,
    reviewStatus: row.review_status as IdeaAnalysisReviewStatus,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  };
}

function mapIdeaAnalysisRow(row: AnalysisRow): IdeaAnalysis {
  return {
    ...mapAnalysisBase(row),
    analysisType: "idea_analysis",
    output: row.output as unknown as IdeaAnalysisOutput,
  };
}

function mapProblemIdentificationRow(row: AnalysisRow): ProblemIdentificationAnalysis {
  return {
    ...mapAnalysisBase(row),
    analysisType: "problem_identification",
    output: row.output as unknown as ProblemIdentificationOutput,
  };
}

function mapIdeaDnaRow(row: AnalysisRow): IdeaDnaAnalysis {
  return {
    ...mapAnalysisBase(row),
    analysisType: "idea_dna",
    output: row.output as unknown as IdeaDnaOutput,
  };
}

/**
 * Fields a caller supplies when inserting a run. `analysis_type` is set by
 * the type-specific wrappers below — callers never pick it implicitly.
 */
type InsertRunBase = Pick<
  TablesInsert<"idea_analyses">,
  | "project_id"
  | "idea_id"
  | "idea_version_id"
  | "created_by"
  | "output"
  | "prompt_id"
  | "prompt_version"
  | "model_id"
  | "request_group_id"
  | "corrected"
>;

/**
 * Insert one analysis run through the SECURITY DEFINER RPC
 * public.persist_idea_analysis (migration 0037). Authenticated clients no
 * longer have INSERT on idea_analyses: the RPC re-checks editor permission and
 * same-project / same-idea-version links and records auth.uid() as created_by.
 *
 * The RPC returns the inserted idea_analyses row; the version number is
 * attached with one follow-up read (RLS-scoped) so the API shape is unchanged.
 */
async function insertRunRow(
  supabase: AppSupabaseClient,
  input: InsertRunBase & { analysis_type: IdeaAnalysisType },
): Promise<AnalysisRow> {
  const { data, error } = await supabase.rpc("persist_idea_analysis", {
    p_project_id: input.project_id,
    p_idea_id: input.idea_id,
    p_idea_version_id: input.idea_version_id,
    p_analysis_type: input.analysis_type,
    p_output: input.output as unknown as Json,
    p_prompt_id: input.prompt_id,
    p_prompt_version: input.prompt_version,
    p_model_id: input.model_id,
    // Nullable SQL args; generated types omit nullability.
    p_request_group_id: input.request_group_id as string,
    p_corrected: input.corrected ?? false,
  });

  if (error) throw databaseError("idea_analyses.insert", error);
  const inserted = Array.isArray(data) ? data[0] : data;
  if (!inserted) throw databaseError("idea_analyses.insert", error ?? "no row returned");

  const { data: withVersion, error: readError } = await supabase
    .from("idea_analyses")
    .select(ANALYSIS_COLUMNS)
    .eq("id", inserted.id)
    .maybeSingle();
  if (readError) throw databaseError("idea_analyses.find", readError);
  if (!withVersion) throw databaseError("idea_analyses.find", readError ?? "row not visible after insert");
  return withVersion as AnalysisRow;
}

// ---------------------------------------------------------------------------
// idea_analysis runs (Phase 4B.1) — signature unchanged
// ---------------------------------------------------------------------------

export async function insertIdeaAnalysis(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"idea_analyses">,
    | "project_id"
    | "idea_id"
    | "idea_version_id"
    | "created_by"
    | "analysis_type"
    | "output"
    | "prompt_id"
    | "prompt_version"
    | "model_id"
    | "request_group_id"
    | "corrected"
  >,
): Promise<IdeaAnalysis> {
  // Force the idea_analysis type regardless of what the caller passes.
  const row = await insertRunRow(supabase, { ...input, analysis_type: "idea_analysis" });
  return mapIdeaAnalysisRow(row);
}

export async function findIdeaAnalysisById(
  supabase: AppSupabaseClient,
  ideaId: string,
  analysisId: string,
): Promise<IdeaAnalysis | null> {
  const { data, error } = await supabase
    .from("idea_analyses")
    .select(ANALYSIS_COLUMNS)
    .eq("idea_id", ideaId)
    .eq("analysis_type", "idea_analysis")
    .eq("id", analysisId)
    .maybeSingle();

  if (error) throw databaseError("idea_analyses.find", error);
  return data ? mapIdeaAnalysisRow(data as AnalysisRow) : null;
}

export async function listIdeaAnalyses(
  supabase: AppSupabaseClient,
  ideaId: string,
  query: ListIdeaAnalysesQuery,
): Promise<{ analyses: IdeaAnalysis[]; total: number }> {
  const { rows, total } = await listRunsByType(supabase, ideaId, "idea_analysis", query);
  return { analyses: rows.map(mapIdeaAnalysisRow), total };
}

// ---------------------------------------------------------------------------
// problem_identification runs (Phase 4B.2)
// ---------------------------------------------------------------------------

export async function insertProblemIdentificationAnalysis(
  supabase: AppSupabaseClient,
  input: InsertRunBase,
): Promise<ProblemIdentificationAnalysis> {
  const row = await insertRunRow(supabase, { ...input, analysis_type: "problem_identification" });
  return mapProblemIdentificationRow(row);
}

export async function findProblemIdentificationById(
  supabase: AppSupabaseClient,
  ideaId: string,
  analysisId: string,
): Promise<ProblemIdentificationAnalysis | null> {
  const { data, error } = await supabase
    .from("idea_analyses")
    .select(ANALYSIS_COLUMNS)
    .eq("idea_id", ideaId)
    .eq("analysis_type", "problem_identification")
    .eq("id", analysisId)
    .maybeSingle();

  if (error) throw databaseError("problem_identifications.find", error);
  return data ? mapProblemIdentificationRow(data as AnalysisRow) : null;
}

export async function listProblemIdentifications(
  supabase: AppSupabaseClient,
  ideaId: string,
  query: ListIdeaAnalysesQuery,
): Promise<{ analyses: ProblemIdentificationAnalysis[]; total: number }> {
  const { rows, total } = await listRunsByType(supabase, ideaId, "problem_identification", query);
  return { analyses: rows.map(mapProblemIdentificationRow), total };
}

// ---------------------------------------------------------------------------
// idea_dna runs (Phase 4B.3)
// ---------------------------------------------------------------------------

export async function insertIdeaDnaAnalysis(
  supabase: AppSupabaseClient,
  input: InsertRunBase,
): Promise<IdeaDnaAnalysis> {
  const row = await insertRunRow(supabase, { ...input, analysis_type: "idea_dna" });
  return mapIdeaDnaRow(row);
}

export async function findIdeaDnaById(
  supabase: AppSupabaseClient,
  ideaId: string,
  analysisId: string,
): Promise<IdeaDnaAnalysis | null> {
  const { data, error } = await supabase
    .from("idea_analyses")
    .select(ANALYSIS_COLUMNS)
    .eq("idea_id", ideaId)
    .eq("analysis_type", "idea_dna")
    .eq("id", analysisId)
    .maybeSingle();

  if (error) throw databaseError("idea_dna.find", error);
  return data ? mapIdeaDnaRow(data as AnalysisRow) : null;
}

export async function listIdeaDnaAnalyses(
  supabase: AppSupabaseClient,
  ideaId: string,
  query: ListIdeaAnalysesQuery,
): Promise<{ analyses: IdeaDnaAnalysis[]; total: number }> {
  const { rows, total } = await listRunsByType(supabase, ideaId, "idea_dna", query);
  return { analyses: rows.map(mapIdeaDnaRow), total };
}

// ---------------------------------------------------------------------------
// generic lookup across all analysis types (Phase 4B.4 review workflow)
// ---------------------------------------------------------------------------

/** Find any analysis run by id, regardless of analysis_type (RLS-scoped). */
export async function findAnalysisRunById(
  supabase: AppSupabaseClient,
  analysisId: string,
): Promise<AnalysisRunBase | null> {
  const { data, error } = await supabase
    .from("idea_analyses")
    .select(ANALYSIS_COLUMNS)
    .eq("id", analysisId)
    .maybeSingle();

  if (error) throw databaseError("idea_analyses.find_run", error);
  return data ? mapAnalysisBase(data as AnalysisRow) : null;
}

// ---------------------------------------------------------------------------
// shared listing
// ---------------------------------------------------------------------------

async function listRunsByType(
  supabase: AppSupabaseClient,
  ideaId: string,
  analysisType: IdeaAnalysisType,
  query: ListIdeaAnalysesQuery,
): Promise<{ rows: AnalysisRow[]; total: number }> {
  const request = supabase
    .from("idea_analyses")
    .select(ANALYSIS_COLUMNS, { count: "exact" })
    .eq("idea_id", ideaId)
    .eq("analysis_type", analysisType)
    .order("created_at", { ascending: query.order === "asc" });

  const { rows, total } = await executePagedQuery<AnalysisRow>(
    request,
    query.page,
    query.pageSize,
    "idea_analyses.list",
  );
  return { rows, total };
}
