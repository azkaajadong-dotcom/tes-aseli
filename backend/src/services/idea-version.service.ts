import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound } from "@/lib/errors/app-error";
import { findIdeaById } from "@/repositories/idea.repository";
import {
  findIdeaVersion,
  listIdeaVersions,
} from "@/repositories/idea-version.repository";
import type { IdeaVersion } from "@/types/idea";

/**
 * Read-only idea version history service.
 *
 * Versions are created by database triggers only; this service never writes
 * them. Authorization is checked against the owning project of the idea.
 */

async function requireIdeaAccess(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
): Promise<void> {
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) throw notFound("Idea");
  await requireProjectPermission(supabase, user, idea.projectId, "content:read");
}

export async function listVersions(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
): Promise<IdeaVersion[]> {
  await requireIdeaAccess(supabase, user, ideaId);
  return listIdeaVersions(supabase, ideaId);
}

export async function getVersion(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
  versionId: string,
): Promise<IdeaVersion> {
  await requireIdeaAccess(supabase, user, ideaId);
  // Scoped by idea_id as well, so a version from another idea (even in the
  // same project) cannot be read through a different idea's URL.
  const version = await findIdeaVersion(supabase, ideaId, versionId);
  if (!version) throw notFound("Idea version");
  return version;
}
