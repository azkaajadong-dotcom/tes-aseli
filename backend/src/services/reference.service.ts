import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { findIdeaById } from "@/repositories/idea.repository";
import {
  deleteReferenceById,
  findReferenceById,
  insertReference,
  listReferencesForProject,
  updateReferenceById,
} from "@/repositories/reference.repository";
import type {
  CreateReferenceInput,
  ListReferencesQuery,
  UpdateReferenceInput,
} from "@/schemas/reference.schema";
import type { Reference, ReferenceListResult } from "@/types/reference";
import { findReferenceSuggestionsByIds } from "@/repositories/reference-intelligence.repository";

/**
 * Reference service.
 *
 * Provenance rules:
 * - References are created by humans through this API (origin = 'human',
 *   status = 'suggested' by default). Approval is an explicit human action:
 *   setting status "approved" records approved_by/approved_at from the
 *   verified session; nothing is auto-approved.
 * - A related idea must belong to the same project. The lookup goes through
 *   RLS, so ideas in other projects are invisible and treated as missing.
 */

async function assertIdeaInProject(
  supabase: AppSupabaseClient,
  projectId: string,
  ideaId: string,
): Promise<void> {
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea || idea.projectId !== projectId) {
    throw notFound("Idea");
  }
}

export async function createReference(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: CreateReferenceInput,
): Promise<Reference> {
  await requireProjectPermission(supabase, user, projectId, "content:write");

  if (input.ideaId) {
    await assertIdeaInProject(supabase, projectId, input.ideaId);
  }

  // A reference created from an AI-suggested lead is still created by a
  // human with real source information; it is marked origin = 'ai_suggestion'
  // and stays status = 'suggested' (pending) until an explicit human approval
  // decision. The suggestion must belong to the same project.
  let origin: "human" | "ai_suggestion" = "human";
  if (input.sourceSuggestionId) {
    const [suggestion] = await findReferenceSuggestionsByIds(supabase, [input.sourceSuggestionId]);
    if (!suggestion || suggestion.projectId !== projectId) {
      throw notFound("Reference suggestion");
    }
    origin = "ai_suggestion";
  }

  return insertReference(supabase, {
    project_id: projectId,
    idea_id: input.ideaId ?? null,
    created_by: user.id,
    title: input.title,
    source_type: input.sourceType,
    source_url: input.sourceUrl ?? null,
    author: input.author ?? null,
    publication: input.publication ?? null,
    published_at: input.publishedAt ?? null,
    summary: input.summary ?? null,
    relevance_explanation: input.relevanceExplanation ?? null,
    source_suggestion_id: input.sourceSuggestionId ?? null,
    origin,
  });
}

export async function listProjectReferences(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListReferencesQuery,
): Promise<ReferenceListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listReferencesForProject(supabase, projectId, query);
}

export async function getReference(
  supabase: AppSupabaseClient,
  user: User,
  referenceId: string,
): Promise<Reference> {
  const reference = await findReferenceById(supabase, referenceId);
  if (!reference) throw notFound("Reference");
  await requireProjectPermission(supabase, user, reference.projectId, "content:read");
  return reference;
}

export async function updateReference(
  supabase: AppSupabaseClient,
  user: User,
  referenceId: string,
  input: UpdateReferenceInput,
): Promise<Reference> {
  const reference = await findReferenceById(supabase, referenceId);
  if (!reference) throw notFound("Reference");
  await requireProjectPermission(supabase, user, reference.projectId, "content:write");

  if (input.ideaId) {
    await assertIdeaInProject(supabase, reference.projectId, input.ideaId);
  }

  // The effective reference must still carry real source information after
  // the patch (mirrors the references_has_source_info DB constraint so the
  // caller gets a 422 instead of an internal error).
  const effectiveSourceUrl =
    input.sourceUrl !== undefined ? input.sourceUrl : reference.sourceUrl;
  const effectiveAuthor =
    input.author !== undefined ? input.author : reference.author;
  const effectivePublication =
    input.publication !== undefined ? input.publication : reference.publication;
  if (!effectiveSourceUrl && !effectiveAuthor && !effectivePublication) {
    throw validationError(
      [
        {
          path: "sourceUrl",
          message: "A reference requires a source URL, publication or author",
        },
      ],
      "Invalid request payload",
    );
  }

  const patch: Parameters<typeof updateReferenceById>[2] = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.sourceType !== undefined) patch.source_type = input.sourceType;
  if (input.sourceUrl !== undefined) patch.source_url = input.sourceUrl;
  if (input.author !== undefined) patch.author = input.author;
  if (input.publication !== undefined) patch.publication = input.publication;
  if (input.publishedAt !== undefined) patch.published_at = input.publishedAt;
  if (input.summary !== undefined) patch.summary = input.summary;
  if (input.relevanceExplanation !== undefined) {
    patch.relevance_explanation = input.relevanceExplanation;
  }
  if (input.ideaId !== undefined) patch.idea_id = input.ideaId;

  try {
    const updated = await updateReferenceById(supabase, referenceId, patch);
    if (!updated) throw notFound("Reference");
    return updated;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

/**
 * Record an explicit human decision on a reference.
 *
 * - approve: status = 'approved', approved_by = caller, approved_at = now.
 * - reject:  status = 'rejected', approval metadata cleared.
 * Approval is never inferred from an edit or a create; it must go through
 * this explicit action, and only a human session can perform it.
 */
export async function decideReference(
  supabase: AppSupabaseClient,
  user: User,
  referenceId: string,
  decision: "approve" | "reject",
): Promise<Reference> {
  const reference = await findReferenceById(supabase, referenceId);
  if (!reference) throw notFound("Reference");
  await requireProjectPermission(supabase, user, reference.projectId, "content:write");

  try {
    const updated = await updateReferenceById(
      supabase,
      referenceId,
      decision === "approve"
        ? {
            status: "approved",
            approved_by: user.id,
            approved_at: new Date().toISOString(),
          }
        : { status: "rejected", approved_by: null, approved_at: null },
    );
    if (!updated) throw notFound("Reference");
    return updated;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function deleteReference(
  supabase: AppSupabaseClient,
  user: User,
  referenceId: string,
): Promise<void> {
  const reference = await findReferenceById(supabase, referenceId);
  if (!reference) throw notFound("Reference");
  await requireProjectPermission(supabase, user, reference.projectId, "content:write");

  // Extracted elements cascade from the reference.
  const deleted = await deleteReferenceById(supabase, referenceId);
  if (!deleted) throw notFound("Reference");
}
