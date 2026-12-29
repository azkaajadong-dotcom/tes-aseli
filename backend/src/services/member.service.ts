import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import {
  canAssignRole,
  canChangeMemberRole,
  canRemoveMember,
  type MembershipAction,
} from "@/lib/auth/membership-rules";
import { conflict, forbidden, notFound } from "@/lib/errors/app-error";
import { postgrestCodeOf } from "@/lib/errors/database";
import {
  deleteProjectMember,
  findProjectMember,
  insertProjectMember,
  listProjectMembers,
  updateProjectMemberRole,
} from "@/repositories/member.repository";
import type {
  AddMemberInput,
  AssignableRole,
  UpdateMemberRoleInput,
} from "@/schemas/member.schema";
import type { ProjectMemberView } from "@/types/member";

function deny(action: Extract<MembershipAction, { allowed: false }>): never {
  switch (action.reason) {
    case "NOT_MANAGER":
      throw forbidden("Only project owners and admins can manage members");
    case "SELF_MODIFICATION":
      throw forbidden("You cannot change your own membership role");
    case "TARGET_IS_OWNER":
      throw forbidden("The project owner membership cannot be changed");
    case "TARGET_NOT_BELOW_ACTOR":
      throw forbidden("You cannot manage a member with an equal or higher role");
    case "ROLE_NOT_ASSIGNABLE":
    case "ROLE_NOT_BELOW_ACTOR":
      throw forbidden("You cannot assign this role");
  }
}

export async function listMembers(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
): Promise<ProjectMemberView[]> {
  await requireProjectPermission(supabase, user, projectId, "member:read");
  return listProjectMembers(supabase, projectId);
}

export async function addMember(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: AddMemberInput,
): Promise<ProjectMemberView> {
  const membership = await requireProjectPermission(
    supabase,
    user,
    projectId,
    "member:manage",
  );

  // Actor must be allowed to assign the requested role.
  const roleCheck = canAssignRole(membership.role, input.role);
  if (!roleCheck.allowed) deny(roleCheck);

  // Self-add is meaningless (already a member) and must not alter own role.
  if (input.userId === user.id) {
    throw forbidden("You cannot add yourself as a project member");
  }

  // Target user must exist (profiles FK); a non-existent user id yields 23503.
  // Duplicate membership is a conflict rather than a silent update.
  const existing = await findProjectMember(supabase, projectId, input.userId);
  if (existing) {
    throw conflict("User is already a member of this project");
  }

  try {
    return await insertProjectMember(supabase, {
      project_id: projectId,
      user_id: input.userId,
      role: input.role,
      invited_by: user.id,
    });
  } catch (error) {
    const code = postgrestCodeOf(error);
    if (code === "23505") {
      throw conflict("User is already a member of this project");
    }
    if (code === "23503") {
      throw notFound("User");
    }
    throw error;
  }
}

export async function updateMemberRole(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  targetUserId: string,
  input: UpdateMemberRoleInput,
): Promise<ProjectMemberView> {
  const membership = await requireProjectPermission(
    supabase,
    user,
    projectId,
    "member:manage",
  );

  const target = await findProjectMember(supabase, projectId, targetUserId);
  if (!target) throw notFound("Project member");

  const check = canChangeMemberRole(
    membership.role,
    user.id,
    targetUserId,
    target.role,
    input.role,
  );
  if (!check.allowed) deny(check);

  const updated = await updateProjectMemberRole(
    supabase,
    projectId,
    targetUserId,
    input.role as AssignableRole,
  );
  if (!updated) throw notFound("Project member");
  return updated;
}

export async function removeMember(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  targetUserId: string,
): Promise<void> {
  const membership = await requireProjectPermission(
    supabase,
    user,
    projectId,
    "member:manage",
  );

  const target = await findProjectMember(supabase, projectId, targetUserId);
  if (!target) throw notFound("Project member");

  const check = canRemoveMember(
    membership.role,
    user.id,
    targetUserId,
    target.role,
  );
  if (!check.allowed) deny(check);

  const removed = await deleteProjectMember(supabase, projectId, targetUserId);
  if (!removed) throw notFound("Project member");
}
