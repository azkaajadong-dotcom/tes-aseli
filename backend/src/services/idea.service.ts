import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import {
  deleteIdeaById,
  findIdeaById,
  insertIdea,
  listIdeasForProject,
  updateIdeaById,
} from "@/repositories/idea.repository";
import type {
  CreateIdeaInput,
  ListIdeasQuery,
  UpdateIdeaInput,
} from "@/schemas/idea.schema";
import type { Idea, IdeaListResult } from "@/types/idea";

/**
 * Idea service.
 *
 * All access uses the caller's authenticated Supabase client (RLS enforced).
 * Version snapshots are created exclusively by the database triggers on
 * ideas insert/update — this service never writes idea_versions.
 */

export async function createIdea(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: CreateIdeaInput,
): Promise<Idea> {
  await requireProjectPermission(supabase, user, projectId, "content:write");

  const idea = await insertIdea(supabase, {
    project_id: projectId,
    created_by: user.id,
    title: input.title,
    raw_idea: input.rawIdea,
    problem_description: input.problemDescription ?? null,
    target_users: input.targetUsers ?? null,
    status: input.status ?? "draft",
  });
  return idea;
}

export async function listProjectIdeas(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListIdeasQuery,
): Promise<IdeaListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listIdeasForProject(supabase, projectId, query);
}

export async function getIdea(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
): Promise<Idea> {
  // Resolve the idea's project first so authorization is checked against the
  // real owning project (a caller-supplied project id is never trusted).
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) throw notFound("Idea");
  await requireProjectPermission(supabase, user, idea.projectId, "content:read");
  return idea;
}

export async function updateIdea(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
  input: UpdateIdeaInput,
): Promise<Idea> {
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) throw notFound("Idea");
  await requireProjectPermission(supabase, user, idea.projectId, "content:write");

  const patch: {
    title?: string;
    raw_idea?: string;
    problem_description?: string | null;
    target_users?: string | null;
    status?: UpdateIdeaInput["status"];
  } = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.rawIdea !== undefined) patch.raw_idea = input.rawIdea;
  if (input.problemDescription !== undefined) {
    patch.problem_description = input.problemDescription;
  }
  if (input.targetUsers !== undefined) patch.target_users = input.targetUsers;
  if (input.status !== undefined) patch.status = input.status;

  // The ideas_snapshot_version_on_update trigger bumps current_version and
  // inserts a new idea_versions row only when content fields actually change.
  const updated = await updateIdeaById(supabase, ideaId, patch);
  if (!updated) throw notFound("Idea");
  return updated;
}

/** Archive an idea (status = archived). Requires content:write. */
export async function archiveIdea(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
): Promise<Idea> {
  return updateIdea(supabase, user, ideaId, { status: "archived" });
}

/**
 * Permanently delete an idea. Traceability policy (Phase 3C):
 * - Hard deletion is owner-only (`project:delete`); editors archive instead.
 * - Deletion is refused (409) while the idea has dependent history (concepts,
 *   references, evaluations) — archive the idea with PATCH {status:"archived"}.
 * - Deleting an idea with no dependents also removes its version history.
 */
export async function deleteIdea(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
): Promise<void> {
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) throw notFound("Idea");
  await requireProjectPermission(supabase, user, idea.projectId, "project:delete");

  try {
    const deleted = await deleteIdeaById(supabase, ideaId);
    if (!deleted) throw notFound("Idea");
  } catch (error) {
    throw translateIntegrityError(error);
  }
}
