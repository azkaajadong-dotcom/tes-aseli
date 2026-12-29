import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, TablesInsert, TablesUpdate } from "@/types/database";
import type { Project, ProjectWithRole } from "@/types/project";
import type { ListProjectsQuery } from "@/schemas/project.schema";
import type { ProjectRole } from "@/lib/auth/roles";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";


const PROJECT_COLUMNS =
  "id, owner_id, name, description, status, created_at, updated_at" as const;

function mapProject(row: Tables<"projects">): Project {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type ProjectWithMembershipRow = Tables<"projects"> & {
  project_members: Array<{ role: ProjectRole; user_id: string }>;
};

export async function insertProject(
  supabase: AppSupabaseClient,
  input: Pick<TablesInsert<"projects">, "name" | "description" | "status" | "owner_id">,
): Promise<Project> {
  const { data, error } = await supabase
    .from("projects")
    .insert(input)
    .select(PROJECT_COLUMNS)
    .single();

  if (error) throw databaseError("projects.insert", error);
  return mapProject(data);
}

export async function findProjectById(
  supabase: AppSupabaseClient,
  projectId: string,
): Promise<Project | null> {
  const { data, error } = await supabase
    .from("projects")
    .select(PROJECT_COLUMNS)
    .eq("id", projectId)
    .maybeSingle();

  if (error) throw databaseError("projects.find_by_id", error);
  return data ? mapProject(data) : null;
}

/**
 * List projects the user is a member of (RLS already restricts visibility;
 * the inner join also returns the caller's role and guarantees membership).
 * Sorting is restricted to an allowlisted column and order direction.
 */
export async function listProjectsForUser(
  supabase: AppSupabaseClient,
  userId: string,
  query: ListProjectsQuery,
): Promise<{ projects: ProjectWithRole[]; total: number }> {
  let request = supabase
    .from("projects")
    .select(
      `${PROJECT_COLUMNS}, project_members!inner(role, user_id)`,
      { count: "exact" },
    )
    .eq("project_members.user_id", userId);

  if (query.status) {
    request = request.eq("status", query.status);
  }

  const { rows, total } = await executePagedQuery<ProjectWithMembershipRow>(
    request.order(query.sort, { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "projects.list",
  );

  const projects = rows.map((row) => {
    const membership = row.project_members[0];
    return {
      ...mapProject(row),
      role: (membership?.role ?? "viewer") as ProjectRole,
    };
  });

  return { projects, total };
}

export async function updateProjectById(
  supabase: AppSupabaseClient,
  projectId: string,
  patch: Pick<TablesUpdate<"projects">, "name" | "description" | "status">,
): Promise<Project | null> {
  const { data, error } = await supabase
    .from("projects")
    .update(patch)
    .eq("id", projectId)
    .select(PROJECT_COLUMNS)
    .maybeSingle();

  if (error) throw databaseError("projects.update", error);
  return data ? mapProject(data) : null;
}

export async function deleteProjectById(
  supabase: AppSupabaseClient,
  projectId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("projects")
    .delete()
    .eq("id", projectId)
    .select("id");

  if (error) throw databaseError("projects.delete", error);
  return (data ?? []).length > 0;
}
