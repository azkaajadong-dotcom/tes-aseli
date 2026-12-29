import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import type { ProjectRole } from "@/lib/auth/roles";
import type { AssignableRole } from "@/schemas/member.schema";
import type { ProjectMemberView } from "@/types/member";
import { databaseError } from "@/lib/errors/database";

const MEMBER_COLUMNS =
  "id, project_id, user_id, role, invited_by, created_at, updated_at" as const;

type MemberWithProfileRow = Tables<"project_members"> & {
  profiles: { display_name: string; avatar_url: string | null } | null;
};

function mapMember(row: MemberWithProfileRow): ProjectMemberView {
  return {
    id: row.id,
    projectId: row.project_id,
    userId: row.user_id,
    role: row.role as ProjectRole,
    invitedBy: row.invited_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    profile: row.profiles
      ? {
          displayName: row.profiles.display_name,
          avatarUrl: row.profiles.avatar_url,
        }
      : null,
  };
}

export async function listProjectMembers(
  supabase: AppSupabaseClient,
  projectId: string,
): Promise<ProjectMemberView[]> {
  const { data, error } = await supabase
    .from("project_members")
    .select(
      `${MEMBER_COLUMNS}, profiles!project_members_user_id_fkey(display_name, avatar_url)`,
    )
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });

  if (error) throw databaseError("project_members.list", error);
  return ((data ?? []) as MemberWithProfileRow[]).map(mapMember);
}

export async function findProjectMember(
  supabase: AppSupabaseClient,
  projectId: string,
  userId: string,
): Promise<ProjectMemberView | null> {
  const { data, error } = await supabase
    .from("project_members")
    .select(
      `${MEMBER_COLUMNS}, profiles!project_members_user_id_fkey(display_name, avatar_url)`,
    )
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw databaseError("project_members.find", error);
  return data ? mapMember(data as MemberWithProfileRow) : null;
}

export async function insertProjectMember(
  supabase: AppSupabaseClient,
  input: {
    project_id: string;
    user_id: string;
    role: AssignableRole;
    invited_by: string;
  },
): Promise<ProjectMemberView> {
  const { data, error } = await supabase
    .from("project_members")
    .insert(input)
    .select(
      `${MEMBER_COLUMNS}, profiles!project_members_user_id_fkey(display_name, avatar_url)`,
    )
    .single();

  if (error) throw databaseError("project_members.insert", error);
  return mapMember(data as MemberWithProfileRow);
}

export async function updateProjectMemberRole(
  supabase: AppSupabaseClient,
  projectId: string,
  userId: string,
  role: AssignableRole,
): Promise<ProjectMemberView | null> {
  const { data, error } = await supabase
    .from("project_members")
    .update({ role })
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .select(
      `${MEMBER_COLUMNS}, profiles!project_members_user_id_fkey(display_name, avatar_url)`,
    )
    .maybeSingle();

  if (error) throw databaseError("project_members.update", error);
  return data ? mapMember(data as MemberWithProfileRow) : null;
}

export async function deleteProjectMember(
  supabase: AppSupabaseClient,
  projectId: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("project_members")
    .delete()
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .select("id");

  if (error) throw databaseError("project_members.delete", error);
  return (data ?? []).length > 0;
}
