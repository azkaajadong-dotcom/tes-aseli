import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, TablesInsert } from "@/types/database";
import type { Decision, ConceptSelection } from "@/types/decision";
import type { ListDecisionsQuery } from "@/schemas/decision.schema";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";


const DECISION_COLUMNS =
  "id, project_id, concept_id, decided_by, title, rationale, outcome, decided_at, created_at" as const;

const SELECTION_COLUMNS =
  "id, project_id, idea_id, concept_id, selected_by, reason, created_at" as const;

function mapDecision(row: Tables<"decisions">): Decision {
  return {
    id: row.id,
    projectId: row.project_id,
    conceptId: row.concept_id,
    decidedBy: row.decided_by,
    title: row.title,
    rationale: row.rationale,
    outcome: row.outcome,
    decidedAt: row.decided_at,
    createdAt: row.created_at,
  };
}

function mapSelection(row: Tables<"concept_selections">): ConceptSelection {
  return {
    id: row.id,
    projectId: row.project_id,
    ideaId: row.idea_id,
    conceptId: row.concept_id,
    selectedBy: row.selected_by,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

export async function insertDecision(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"decisions">,
    "project_id" | "concept_id" | "decided_by" | "title" | "rationale" | "outcome"
  >,
): Promise<Decision> {
  const { data, error } = await supabase
    .from("decisions")
    .insert(input)
    .select(DECISION_COLUMNS)
    .single();

  if (error) throw databaseError("decisions.insert", error);
  return mapDecision(data);
}

export async function findDecisionById(
  supabase: AppSupabaseClient,
  decisionId: string,
): Promise<Decision | null> {
  const { data, error } = await supabase
    .from("decisions")
    .select(DECISION_COLUMNS)
    .eq("id", decisionId)
    .maybeSingle();

  if (error) throw databaseError("decisions.find", error);
  return data ? mapDecision(data) : null;
}

export async function listDecisionsForConcept(
  supabase: AppSupabaseClient,
  conceptId: string,
): Promise<Decision[]> {
  const { data, error } = await supabase
    .from("decisions")
    .select(DECISION_COLUMNS)
    .eq("concept_id", conceptId)
    .order("decided_at", { ascending: false });

  if (error) throw databaseError("decisions.list_for_concept", error);
  return (data ?? []).map(mapDecision);
}

export async function listDecisionsForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  query: ListDecisionsQuery,
): Promise<{ decisions: Decision[]; total: number }> {
  let request = supabase
    .from("decisions")
    .select(DECISION_COLUMNS, { count: "exact" })
    .eq("project_id", projectId);

  if (query.outcome) request = request.eq("outcome", query.outcome);
  if (query.conceptId) request = request.eq("concept_id", query.conceptId);

  const { rows, total } = await executePagedQuery<Tables<"decisions">>(
    request.order("decided_at", { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "decisions.list_for_project",
  );
  return { decisions: rows.map(mapDecision), total };
}

export async function insertSelection(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"concept_selections">,
    "project_id" | "idea_id" | "concept_id" | "selected_by" | "reason"
  >,
): Promise<ConceptSelection> {
  const { data, error } = await supabase
    .from("concept_selections")
    .insert(input)
    .select(SELECTION_COLUMNS)
    .single();

  if (error) throw databaseError("concept_selections.insert", error);
  return mapSelection(data);
}

/** Latest selection per idea for the given idea ids. */
export async function listSelectionsForIdeas(
  supabase: AppSupabaseClient,
  ideaIds: string[],
): Promise<ConceptSelection[]> {
  if (ideaIds.length === 0) return [];
  const { data, error } = await supabase
    .from("concept_selections")
    .select(SELECTION_COLUMNS)
    .in("idea_id", ideaIds)
    .order("created_at", { ascending: false });

  if (error) throw databaseError("concept_selections.list", error);
  return (data ?? []).map(mapSelection);
}
