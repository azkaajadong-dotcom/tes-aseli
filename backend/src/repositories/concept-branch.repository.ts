import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import type { ConceptBranch } from "@/types/concept-branch";
import { databaseError } from "@/lib/errors/database";

const BRANCH_COLUMNS =
  "id, project_id, source_concept_id, target_concept_id, branch_reason, created_by, created_at" as const;

function mapBranch(row: Tables<"concept_branches">): ConceptBranch {
  return {
    id: row.id,
    projectId: row.project_id,
    sourceConceptId: row.source_concept_id,
    targetConceptId: row.target_concept_id,
    branchReason: row.branch_reason,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

/** Branches where this concept is the source (its outgoing child branches). */
export async function listBranchesFromConcept(
  supabase: AppSupabaseClient,
  conceptId: string,
): Promise<ConceptBranch[]> {
  const { data, error } = await supabase
    .from("concept_branches")
    .select(BRANCH_COLUMNS)
    .eq("source_concept_id", conceptId)
    .order("created_at", { ascending: true });

  if (error) throw databaseError("concept_branches.list_from", error);
  return (data ?? []).map(mapBranch);
}

/** All branches touching a concept (as source or target). */
export async function listBranchesForConcept(
  supabase: AppSupabaseClient,
  conceptId: string,
): Promise<{ outgoing: ConceptBranch[]; incoming: ConceptBranch[] }> {
  const { data, error } = await supabase
    .from("concept_branches")
    .select(BRANCH_COLUMNS)
    .or(`source_concept_id.eq.${conceptId},target_concept_id.eq.${conceptId}`)
    .order("created_at", { ascending: true });

  if (error) throw databaseError("concept_branches.list_for", error);
  const branches = (data ?? []).map(mapBranch);
  return {
    outgoing: branches.filter((b) => b.sourceConceptId === conceptId),
    incoming: branches.filter((b) => b.targetConceptId === conceptId),
  };
}

export async function findBranchById(
  supabase: AppSupabaseClient,
  branchId: string,
): Promise<ConceptBranch | null> {
  const { data, error } = await supabase
    .from("concept_branches")
    .select(BRANCH_COLUMNS)
    .eq("id", branchId)
    .maybeSingle();

  if (error) throw databaseError("concept_branches.find", error);
  return data ? mapBranch(data) : null;
}

export async function insertBranch(
  supabase: AppSupabaseClient,
  input: Pick<
    Tables<"concept_branches">,
    "project_id" | "source_concept_id" | "target_concept_id" | "branch_reason" | "created_by"
  >,
): Promise<ConceptBranch> {
  const { data, error } = await supabase
    .from("concept_branches")
    .insert(input)
    .select(BRANCH_COLUMNS)
    .single();

  if (error) throw databaseError("concept_branches.insert", error);
  return mapBranch(data);
}

export async function deleteBranchById(
  supabase: AppSupabaseClient,
  branchId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("concept_branches")
    .delete()
    .eq("id", branchId)
    .select("id");

  if (error) throw databaseError("concept_branches.delete", error);
  return (data ?? []).length > 0;
}
