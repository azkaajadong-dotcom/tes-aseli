import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { findReferenceById } from "@/repositories/reference.repository";
import {
  deleteExtractedElementById,
  findExtractedElementById,
  insertExtractedElement,
  listElementsForProject,
  listElementsForReference,
  updateExtractedElementById,
} from "@/repositories/extracted-element.repository";
import type {
  CreateExtractedElementInput,
  ListElementsQuery,
  ListProjectElementsQuery,
  UpdateExtractedElementInput,
} from "@/schemas/extracted-element.schema";
import type {
  ExtractedElement,
  ExtractedElementListResult,
} from "@/types/reference";

/**
 * Extracted element service.
 *
 * An extracted element always belongs to the same project as its source
 * reference. The reference is resolved through RLS, the caller's permission
 * is checked against that reference's project, and the element inherits that
 * project id. The database trigger extracted_elements_validate_links enforces
 * the same rule.
 */

export async function listReferenceElements(
  supabase: AppSupabaseClient,
  user: User,
  referenceId: string,
  query: ListElementsQuery,
): Promise<ExtractedElementListResult> {
  const reference = await findReferenceById(supabase, referenceId);
  if (!reference) throw notFound("Reference");
  await requireProjectPermission(supabase, user, reference.projectId, "content:read");
  return listElementsForReference(supabase, referenceId, query);
}

export async function listProjectElements(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListProjectElementsQuery,
): Promise<ExtractedElementListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listElementsForProject(supabase, projectId, query);
}

export async function createExtractedElement(
  supabase: AppSupabaseClient,
  user: User,
  referenceId: string,
  input: CreateExtractedElementInput,
): Promise<ExtractedElement> {
  const reference = await findReferenceById(supabase, referenceId);
  if (!reference) throw notFound("Reference");
  await requireProjectPermission(supabase, user, reference.projectId, "content:write");

  return insertExtractedElement(supabase, {
    reference_id: referenceId,
    project_id: reference.projectId,
    created_by: user.id,
    label: input.label,
    element_type: input.elementType ?? "other",
    content: input.content,
    rationale: input.rationale ?? null,
  });
}

export async function getExtractedElement(
  supabase: AppSupabaseClient,
  user: User,
  elementId: string,
): Promise<ExtractedElement> {
  const element = await findExtractedElementById(supabase, elementId);
  if (!element) throw notFound("Extracted element");
  await requireProjectPermission(supabase, user, element.projectId, "content:read");
  return element;
}

export async function updateExtractedElement(
  supabase: AppSupabaseClient,
  user: User,
  elementId: string,
  input: UpdateExtractedElementInput,
): Promise<ExtractedElement> {
  const element = await findExtractedElementById(supabase, elementId);
  if (!element) throw notFound("Extracted element");
  await requireProjectPermission(supabase, user, element.projectId, "content:write");

  const patch: Parameters<typeof updateExtractedElementById>[2] = {};
  if (input.label !== undefined) patch.label = input.label;
  if (input.elementType !== undefined) patch.element_type = input.elementType;
  if (input.content !== undefined) patch.content = input.content;
  if (input.rationale !== undefined) patch.rationale = input.rationale;

  try {
    const updated = await updateExtractedElementById(supabase, elementId, patch);
    if (!updated) throw notFound("Extracted element");
    return updated;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function deleteExtractedElement(
  supabase: AppSupabaseClient,
  user: User,
  elementId: string,
): Promise<void> {
  const element = await findExtractedElementById(supabase, elementId);
  if (!element) throw notFound("Extracted element");
  await requireProjectPermission(supabase, user, element.projectId, "content:write");

  const deleted = await deleteExtractedElementById(supabase, elementId);
  if (!deleted) throw notFound("Extracted element");
}
