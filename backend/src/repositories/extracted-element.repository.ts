import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, TablesInsert, TablesUpdate } from "@/types/database";
import type { ExtractedElement } from "@/types/reference";
import type { ListElementsQuery } from "@/schemas/extracted-element.schema";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";


const ELEMENT_COLUMNS =
  "id, reference_id, project_id, label, element_type, content, rationale, source_excerpt, extraction_run_id, origin, approved_by, approved_at, created_by, created_at, updated_at" as const;

function mapElement(row: Tables<"extracted_elements">): ExtractedElement {
  return {
    id: row.id,
    referenceId: row.reference_id,
    projectId: row.project_id,
    label: row.label,
    elementType: row.element_type,
    content: row.content,
    rationale: row.rationale,
    sourceExcerpt: row.source_excerpt,
    extractionRunId: row.extraction_run_id,
    origin: row.origin,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function insertExtractedElement(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"extracted_elements">,
    | "reference_id"
    | "project_id"
    | "created_by"
    | "label"
    | "element_type"
    | "content"
    | "rationale"
  >,
): Promise<ExtractedElement> {
  const { data, error } = await supabase
    .from("extracted_elements")
    .insert(input)
    .select(ELEMENT_COLUMNS)
    .single();

  if (error) throw databaseError("extracted_elements.insert", error);
  return mapElement(data);
}

export async function findExtractedElementById(
  supabase: AppSupabaseClient,
  elementId: string,
): Promise<ExtractedElement | null> {
  const { data, error } = await supabase
    .from("extracted_elements")
    .select(ELEMENT_COLUMNS)
    .eq("id", elementId)
    .maybeSingle();

  if (error) throw databaseError("extracted_elements.find_by_id", error);
  return data ? mapElement(data) : null;
}

export async function listElementsForReference(
  supabase: AppSupabaseClient,
  referenceId: string,
  query: ListElementsQuery,
): Promise<{ elements: ExtractedElement[]; total: number }> {
  let request = supabase
    .from("extracted_elements")
    .select(ELEMENT_COLUMNS, { count: "exact" })
    .eq("reference_id", referenceId);

  if (query.elementType) {
    request = request.eq("element_type", query.elementType);
  }

  const { rows, total } = await executePagedQuery<Tables<"extracted_elements">>(
    request.order(query.sort, { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "extracted_elements.list",
  );
  return { elements: rows.map(mapElement), total };
}

export async function listElementsForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  query: {
    page: number;
    pageSize: number;
    order: "asc" | "desc";
    elementType?: string;
    origin?: "human" | "ai_suggestion";
    /** Only elements usable as generation input: human-created or
     * human-approved AI-extracted elements. */
    usableOnly?: boolean;
  },
): Promise<{ elements: ExtractedElement[]; total: number }> {
  let request = supabase
    .from("extracted_elements")
    .select(ELEMENT_COLUMNS, { count: "exact" })
    .eq("project_id", projectId);
  if (query.elementType) request = request.eq("element_type", query.elementType);
  if (query.origin) request = request.eq("origin", query.origin);
  if (query.usableOnly) request = request.or("origin.eq.human,approved_by.not.is.null");

  const { rows, total } = await executePagedQuery<Tables<"extracted_elements">>(
    request.order("created_at", { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "extracted_elements.list_for_project",
  );
  return { elements: rows.map(mapElement), total };
}

export async function updateExtractedElementById(
  supabase: AppSupabaseClient,
  elementId: string,
  patch: Pick<
    TablesUpdate<"extracted_elements">,
    "label" | "element_type" | "content" | "rationale"
  >,
): Promise<ExtractedElement | null> {
  const { data, error } = await supabase
    .from("extracted_elements")
    .update(patch)
    .eq("id", elementId)
    .select(ELEMENT_COLUMNS)
    .maybeSingle();

  if (error) throw databaseError("extracted_elements.update", error);
  return data ? mapElement(data) : null;
}

export async function deleteExtractedElementById(
  supabase: AppSupabaseClient,
  elementId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("extracted_elements")
    .delete()
    .eq("id", elementId)
    .select("id");

  if (error) throw databaseError("extracted_elements.delete", error);
  return (data ?? []).length > 0;
}
