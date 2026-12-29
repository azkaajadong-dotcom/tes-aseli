import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, TablesInsert, TablesUpdate } from "@/types/database";
import type { Reference } from "@/types/reference";
import type { ListReferencesQuery } from "@/schemas/reference.schema";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";


const REFERENCE_COLUMNS =
  "id, project_id, idea_id, created_by, title, source_type, source_url, author, publication, published_at, summary, relevance_explanation, status, origin, source_suggestion_id, approved_by, approved_at, created_at, updated_at" as const;

function mapReference(row: Tables<"references">): Reference {
  return {
    id: row.id,
    projectId: row.project_id,
    ideaId: row.idea_id,
    createdBy: row.created_by,
    title: row.title,
    sourceType: row.source_type,
    sourceUrl: row.source_url,
    author: row.author,
    publication: row.publication,
    publishedAt: row.published_at,
    summary: row.summary,
    relevanceExplanation: row.relevance_explanation,
    status: row.status,
    origin: row.origin,
    sourceSuggestionId: row.source_suggestion_id,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function insertReference(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"references">,
    | "project_id"
    | "idea_id"
    | "created_by"
    | "title"
    | "source_type"
    | "source_url"
    | "author"
    | "publication"
    | "published_at"
    | "summary"
    | "relevance_explanation"
    | "source_suggestion_id"
    | "origin"
  >,
): Promise<Reference> {
  // status defaults to 'suggested' in the database; approval metadata is
  // never set on creation. origin is 'human' unless the caller classifies a
  // human-created reference that came from an AI suggestion lead.
  const { data, error } = await supabase
    .from("references")
    .insert(input)
    .select(REFERENCE_COLUMNS)
    .single();

  if (error) throw databaseError("references.insert", error);
  return mapReference(data);
}

export async function findReferenceById(
  supabase: AppSupabaseClient,
  referenceId: string,
): Promise<Reference | null> {
  const { data, error } = await supabase
    .from("references")
    .select(REFERENCE_COLUMNS)
    .eq("id", referenceId)
    .maybeSingle();

  if (error) throw databaseError("references.find_by_id", error);
  return data ? mapReference(data) : null;
}

export async function listReferencesForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  query: ListReferencesQuery,
): Promise<{ references: Reference[]; total: number }> {
  let request = supabase
    .from("references")
    .select(REFERENCE_COLUMNS, { count: "exact" })
    .eq("project_id", projectId);

  if (query.status) request = request.eq("status", query.status);
  if (query.ideaId) request = request.eq("idea_id", query.ideaId);

  const { rows, total } = await executePagedQuery<Tables<"references">>(
    request.order(query.sort, { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "references.list",
  );
  return { references: rows.map(mapReference), total };
}

export async function updateReferenceById(
  supabase: AppSupabaseClient,
  referenceId: string,
  patch: Pick<
    TablesUpdate<"references">,
    | "title"
    | "source_type"
    | "source_url"
    | "author"
    | "publication"
    | "published_at"
    | "summary"
    | "relevance_explanation"
    | "idea_id"
    | "status"
    | "approved_by"
    | "approved_at"
  >,
): Promise<Reference | null> {
  const { data, error } = await supabase
    .from("references")
    .update(patch)
    .eq("id", referenceId)
    .select(REFERENCE_COLUMNS)
    .maybeSingle();

  if (error) throw databaseError("references.update", error);
  return data ? mapReference(data) : null;
}

export async function deleteReferenceById(
  supabase: AppSupabaseClient,
  referenceId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("references")
    .delete()
    .eq("id", referenceId)
    .select("id");

  if (error) throw databaseError("references.delete", error);
  return (data ?? []).length > 0;
}
