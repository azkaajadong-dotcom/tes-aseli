import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { findIdeaById } from "@/repositories/idea.repository";
import {
  deleteConceptById,
  findConceptById,
  insertConcept,
  listConceptsForIdea,
  updateConceptById,
} from "@/repositories/concept.repository";
import type {
  CreateConceptInput,
  ListConceptsQuery,
  UpdateConceptInput,
} from "@/schemas/concept.schema";
import type { Concept, ConceptListResult } from "@/types/concept";

/**
 * Concept service.
 *
 * A concept belongs to a project and (for concepts created here) to an idea in
 * that project. project_id is always derived from the idea — never accepted
 * from the client — and the creator is the authenticated session user.
 * Alternatives are additive: creating a concept never modifies other concepts.
 */

export async function createConcept(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
  input: CreateConceptInput,
): Promise<Concept> {
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) throw notFound("Idea");
  await requireProjectPermission(supabase, user, idea.projectId, "content:write");

  if (input.parentConceptId) {
    const parent = await findConceptById(supabase, input.parentConceptId);
    if (!parent || parent.projectId !== idea.projectId) {
      throw notFound("Parent concept");
    }
  }

  try {
    return await insertConcept(supabase, {
      project_id: idea.projectId,
      idea_id: idea.id,
      parent_concept_id: input.parentConceptId ?? null,
      created_by: user.id,
      title: input.title,
      description: input.description,
      differences: input.differences ?? null,
      benefits: input.benefits ?? null,
      limitations: input.limitations ?? null,
      next_steps: input.nextSteps ?? null,
      status: input.status ?? "draft",
    });
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function listIdeaConcepts(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
  query: ListConceptsQuery,
): Promise<ConceptListResult> {
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) throw notFound("Idea");
  await requireProjectPermission(supabase, user, idea.projectId, "content:read");
  return listConceptsForIdea(supabase, ideaId, query);
}

export async function getConcept(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
): Promise<Concept> {
  const concept = await findConceptById(supabase, conceptId);
  if (!concept) throw notFound("Concept");
  await requireProjectPermission(supabase, user, concept.projectId, "content:read");
  return concept;
}

export async function updateConcept(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
  input: UpdateConceptInput,
): Promise<Concept> {
  const concept = await findConceptById(supabase, conceptId);
  if (!concept) throw notFound("Concept");
  await requireProjectPermission(supabase, user, concept.projectId, "content:write");

  const patch: {
    title?: string;
    description?: string;
    differences?: string | null;
    benefits?: string | null;
    limitations?: string | null;
    next_steps?: string | null;
    status?: UpdateConceptInput["status"];
  } = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.differences !== undefined) patch.differences = input.differences;
  if (input.benefits !== undefined) patch.benefits = input.benefits;
  if (input.limitations !== undefined) patch.limitations = input.limitations;
  if (input.nextSteps !== undefined) patch.next_steps = input.nextSteps;
  if (input.status !== undefined) patch.status = input.status;

  try {
    const updated = await updateConceptById(supabase, conceptId, patch);
    if (!updated) throw notFound("Concept");
    return updated;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

/** Archive a concept (status = archived). Rejected alternatives stay intact. */
export async function archiveConcept(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
): Promise<Concept> {
  return updateConcept(supabase, user, conceptId, { status: "archived" });
}

/**
 * Delete a concept. Concepts with dependent creative history (branches, child
 * concepts, decisions or selections) cannot be deleted — the database trigger
 * refuses and the service returns 409; archive instead.
 */
export async function deleteConcept(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
): Promise<void> {
  const concept = await findConceptById(supabase, conceptId);
  if (!concept) throw notFound("Concept");
  await requireProjectPermission(supabase, user, concept.projectId, "content:write");

  try {
    const deleted = await deleteConceptById(supabase, conceptId);
    if (!deleted) throw notFound("Concept");
  } catch (error) {
    const translated = translateIntegrityError(error);
    if (translated !== error) throw translated;
    throw error;
  }
}
