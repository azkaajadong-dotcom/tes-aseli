import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, TablesInsert, TablesUpdate } from "@/types/database";
import type { Idea } from "@/types/idea";
import type { ListIdeasQuery } from "@/schemas/idea.schema";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";


const IDEA_COLUMNS =
  "id, project_id, created_by, title, raw_idea, problem_description, target_users, status, current_version, analysis, analysis_model, analysis_prompt_version, analysis_generated_at, created_at, updated_at" as const;

function mapIdea(row: Tables<"ideas">): Idea {
  return {
    id: row.id,
    projectId: row.project_id,
    createdBy: row.created_by,
    title: row.title,
    rawIdea: row.raw_idea,
    problemDescription: row.problem_description,
    targetUsers: row.target_users,
    status: row.status,
    currentVersion: row.current_version,
    analysis: row.analysis,
    analysisModel: row.analysis_model,
    analysisPromptVersion: row.analysis_prompt_version,
    analysisGeneratedAt: row.analysis_generated_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function insertIdea(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"ideas">,
    | "project_id"
    | "created_by"
    | "title"
    | "raw_idea"
    | "problem_description"
    | "target_users"
    | "status"
  >,
): Promise<Idea> {
  const { data, error } = await supabase
    .from("ideas")
    .insert(input)
    .select(IDEA_COLUMNS)
    .single();

  if (error) throw databaseError("ideas.insert", error);
  return mapIdea(data);
}

export async function findIdeaById(
  supabase: AppSupabaseClient,
  ideaId: string,
): Promise<Idea | null> {
  const { data, error } = await supabase
    .from("ideas")
    .select(IDEA_COLUMNS)
    .eq("id", ideaId)
    .maybeSingle();

  if (error) throw databaseError("ideas.find_by_id", error);
  return data ? mapIdea(data) : null;
}

export async function listIdeasForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  query: ListIdeasQuery,
): Promise<{ ideas: Idea[]; total: number }> {
  let request = supabase
    .from("ideas")
    .select(IDEA_COLUMNS, { count: "exact" })
    .eq("project_id", projectId);

  if (query.status) {
    request = request.eq("status", query.status);
  }

  const { rows, total } = await executePagedQuery<Tables<"ideas">>(
    request.order(query.sort, { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "ideas.list",
  );
  return { ideas: rows.map(mapIdea), total };
}

export async function updateIdeaById(
  supabase: AppSupabaseClient,
  ideaId: string,
  patch: Pick<
    TablesUpdate<"ideas">,
    "title" | "raw_idea" | "problem_description" | "target_users" | "status"
  >,
): Promise<Idea | null> {
  const { data, error } = await supabase
    .from("ideas")
    .update(patch)
    .eq("id", ideaId)
    .select(IDEA_COLUMNS)
    .maybeSingle();

  if (error) throw databaseError("ideas.update", error);
  return data ? mapIdea(data) : null;
}

export async function deleteIdeaById(
  supabase: AppSupabaseClient,
  ideaId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("ideas")
    .delete()
    .eq("id", ideaId)
    .select("id");

  if (error) throw databaseError("ideas.delete", error);
  return (data ?? []).length > 0;
}
