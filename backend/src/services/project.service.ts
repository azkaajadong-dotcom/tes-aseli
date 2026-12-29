import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound } from "@/lib/errors/app-error";
import {
  deleteProjectById,
  findProjectById,
  insertProject,
  listProjectsForUser,
  updateProjectById,
} from "@/repositories/project.repository";
import type {
  CreateProjectInput,
  ListProjectsQuery,
  UpdateProjectInput,
} from "@/schemas/project.schema";
import type { ProjectListResult, ProjectWithRole } from "@/types/project";

/**
 * Project service. All database access uses the caller's authenticated
 * Supabase client (RLS enforced); the service-role client is not used.
 */

export async function createProject(
  supabase: AppSupabaseClient,
  user: User,
  input: CreateProjectInput,
): Promise<ProjectWithRole> {
  // owner_id always comes from the verified session, never the request body.
  // The projects_add_owner_membership trigger creates the owner membership.
  const project = await insertProject(supabase, {
    name: input.name,
    description: input.description ?? null,
    status: input.status ?? "draft",
    owner_id: user.id,
  });

  return { ...project, role: "owner" };
}

export async function listProjects(
  supabase: AppSupabaseClient,
  user: User,
  query: ListProjectsQuery,
): Promise<ProjectListResult> {
  const { projects, total } = await listProjectsForUser(
    supabase,
    user.id,
    query,
  );
  return { projects, total };
}

export async function getProject(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
): Promise<ProjectWithRole> {
  const membership = await requireProjectPermission(
    supabase,
    user,
    projectId,
    "project:read",
  );
  const project = await findProjectById(supabase, projectId);
  if (!project) throw notFound("Project");
  return { ...project, role: membership.role };
}

export async function updateProject(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: UpdateProjectInput,
): Promise<ProjectWithRole> {
  const membership = await requireProjectPermission(
    supabase,
    user,
    projectId,
    "project:update",
  );

  const patch: {
    name?: string;
    description?: string | null;
    status?: UpdateProjectInput["status"];
  } = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.status !== undefined) patch.status = input.status;

  const updated = await updateProjectById(supabase, projectId, patch);
  if (!updated) throw notFound("Project");
  return { ...updated, role: membership.role };
}

/** Delete a project and everything cascading from it. Owner only. */
export async function deleteProject(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
): Promise<void> {
  await requireProjectPermission(supabase, user, projectId, "project:delete");
  const deleted = await deleteProjectById(supabase, projectId);
  if (!deleted) throw notFound("Project");
}

