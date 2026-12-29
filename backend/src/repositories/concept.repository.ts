import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, TablesInsert, TablesUpdate } from "@/types/database";
import type { Concept } from "@/types/concept";
import type { ListConceptsQuery } from "@/schemas/concept.schema";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";


const CONCEPT_COLUMNS =
  "id, project_id, idea_id, parent_concept_id, created_by, title, description, differences, benefits, limitations, next_steps, status, origin, generation_model, generation_prompt_version, generation_instructions, generation_run_id, approved_by, approved_at, created_at, updated_at" as const;

function mapConcept(row: Tables<"concepts">): Concept {
  return {
    id: row.id,
    projectId: row.project_id,
    ideaId: row.idea_id,
    parentConceptId: row.parent_concept_id,
    createdBy: row.created_by,
    title: row.title,
    description: row.description,
    differences: row.differences,
    benefits: row.benefits,
    limitations: row.limitations,
    nextSteps: row.next_steps,
    status: row.status,
    origin: row.origin,
    generationModel: row.generation_model,
    generationPromptVersion: row.generation_prompt_version,
    generationInstructions: row.generation_instructions,
    generationRunId: row.generation_run_id,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function insertConcept(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"concepts">,
    | "project_id"
    | "idea_id"
    | "parent_concept_id"
    | "created_by"
    | "title"
    | "description"
    | "differences"
    | "benefits"
    | "limitations"
    | "next_steps"
    | "status"
  >,
): Promise<Concept> {
  const { data, error } = await supabase
    .from("concepts")
    .insert(input)
    .select(CONCEPT_COLUMNS)
    .single();

  if (error) throw databaseError("concepts.insert", error);
  return mapConcept(data);
}

export async function findConceptById(
  supabase: AppSupabaseClient,
  conceptId: string,
): Promise<Concept | null> {
  const { data, error } = await supabase
    .from("concepts")
    .select(CONCEPT_COLUMNS)
    .eq("id", conceptId)
    .maybeSingle();

  if (error) throw databaseError("concepts.find_by_id", error);
  return data ? mapConcept(data) : null;
}

/** Fetch several concepts by id (used by comparison); RLS scopes visibility. */
export async function findConceptsByIds(
  supabase: AppSupabaseClient,
  conceptIds: string[],
): Promise<Concept[]> {
  const { data, error } = await supabase
    .from("concepts")
    .select(CONCEPT_COLUMNS)
    .in("id", conceptIds);

  if (error) throw databaseError("concepts.find_by_ids", error);
  return (data ?? []).map(mapConcept);
}

export async function listConceptsForIdea(
  supabase: AppSupabaseClient,
  ideaId: string,
  query: ListConceptsQuery,
): Promise<{ concepts: Concept[]; total: number }> {
  let request = supabase
    .from("concepts")
    .select(CONCEPT_COLUMNS, { count: "exact" })
    .eq("idea_id", ideaId);

  if (query.status) request = request.eq("status", query.status);

  const { rows, total } = await executePagedQuery<Tables<"concepts">>(
    request.order(query.sort, { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "concepts.list",
  );
  return { concepts: rows.map(mapConcept), total };
}

export async function updateConceptById(
  supabase: AppSupabaseClient,
  conceptId: string,
  patch: Pick<
    TablesUpdate<"concepts">,
    | "title"
    | "description"
    | "differences"
    | "benefits"
    | "limitations"
    | "next_steps"
    | "status"
  >,
): Promise<Concept | null> {
  const { data, error } = await supabase
    .from("concepts")
    .update(patch)
    .eq("id", conceptId)
    .select(CONCEPT_COLUMNS)
    .maybeSingle();

  if (error) throw databaseError("concepts.update", error);
  return data ? mapConcept(data) : null;
}

export async function deleteConceptById(
  supabase: AppSupabaseClient,
  conceptId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("concepts")
    .delete()
    .eq("id", conceptId)
    .select("id");

  if (error) throw databaseError("concepts.delete", error);
  return (data ?? []).length > 0;
}
