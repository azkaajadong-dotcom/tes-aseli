import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import { forbidden, notFound } from "@/lib/errors/app-error";
import {
  roleHasPermission,
  type ProjectPermission,
  type ProjectRole,
} from "@/lib/auth/roles";

export interface ProjectMembership {
  projectId: string;
  userId: string;
  role: ProjectRole;
}

/**
 * Look up the caller's membership in a project.
 *
 * Relies on RLS: a user who is not a member cannot see the project_members
 * row, so a non-member (and a non-existent project) both yield null. Callers
 * therefore must respond 404 rather than 403, which also avoids leaking
 * whether a project id exists.
 */
export async function getProjectMembership(
  supabase: AppSupabaseClient,
  projectId: string,
  userId: string,
): Promise<ProjectMembership | null> {
  const { data, error } = await supabase
    .from("project_members")
    .select("project_id, user_id, role")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    // Treat any lookup failure as "no membership"; callers log at a higher
    // level. Never fail open.
    return null;
  }
  if (!data) return null;

  return {
    projectId: data.project_id,
    userId: data.user_id,
    role: data.role as ProjectRole,
  };
}

/**
 * Verify that the authenticated user is a member of the project with a role
 * that grants `permission`. Never trust a project_id without this check.
 *
 * Throws NOT_FOUND when the user is not a member (RLS hides the project) and
 * FORBIDDEN when they are a member but lack the required permission.
 */
export async function requireProjectPermission(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  permission: ProjectPermission,
): Promise<ProjectMembership> {
  const membership = await getProjectMembership(supabase, projectId, user.id);
  if (!membership) {
    throw notFound("Project");
  }
  if (!roleHasPermission(membership.role, permission)) {
    throw forbidden();
  }
  return membership;
}
