import {
  ROLE_RANK,
  type ProjectRole,
} from "@/lib/auth/roles";
import type { AssignableRole } from "@/schemas/member.schema";

/**
 * Pure membership-management rules (unit-testable, no I/O).
 *
 * Role hierarchy: owner > admin > editor > viewer.
 *
 * Rules enforced on top of the database policies/triggers:
 * 1. Only members with `member:manage` (owner, admin) can manage membership.
 * 2. A member can only manage (add/update/remove) targets whose current role
 *    ranks STRICTLY BELOW their own role. Admins therefore manage editors and
 *    viewers but cannot touch other admins or the owner.
 * 3. A member can only assign roles that rank strictly below their own and
 *    that are not `owner`. The owner role is never assignable: ownership is
 *    fixed at project creation and cannot be transferred through ordinary
 *    role updates, so admins can never take ownership.
 * 4. Nobody can change their own role (no self-promotion or self-demotion).
 * 5. The owner membership can never be modified or removed here; deleting a
 *    project (owner-only) removes it by cascade.
 */

export type MembershipAction =
  | { allowed: true }
  | { allowed: false; reason: MembershipDeniedReason };

export type MembershipDeniedReason =
  | "NOT_MANAGER"
  | "SELF_MODIFICATION"
  | "TARGET_IS_OWNER"
  | "TARGET_NOT_BELOW_ACTOR"
  | "ROLE_NOT_ASSIGNABLE"
  | "ROLE_NOT_BELOW_ACTOR";

export function isManagerRole(role: ProjectRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/** Can `actorRole` add/update/remove a member whose current role is `targetRole`? */
export function canManageTargetRole(
  actorRole: ProjectRole,
  targetRole: ProjectRole,
): MembershipAction {
  if (!isManagerRole(actorRole)) return { allowed: false, reason: "NOT_MANAGER" };
  if (targetRole === "owner") {
    return { allowed: false, reason: "TARGET_IS_OWNER" };
  }
  if (ROLE_RANK[actorRole] <= ROLE_RANK[targetRole]) {
    return { allowed: false, reason: "TARGET_NOT_BELOW_ACTOR" };
  }
  return { allowed: true };
}

/** Can `actorRole` assign `role` when adding a member or updating a role? */
export function canAssignRole(
  actorRole: ProjectRole,
  role: AssignableRole,
): MembershipAction {
  if (!isManagerRole(actorRole)) return { allowed: false, reason: "NOT_MANAGER" };
  if ((role as string) === "owner") {
    return { allowed: false, reason: "ROLE_NOT_ASSIGNABLE" };
  }
  if (ROLE_RANK[actorRole] <= ROLE_RANK[role]) {
    return { allowed: false, reason: "ROLE_NOT_BELOW_ACTOR" };
  }
  return { allowed: true };
}

/** Combined check for changing an existing member's role. */
export function canChangeMemberRole(
  actorRole: ProjectRole,
  actorUserId: string,
  targetUserId: string,
  currentTargetRole: ProjectRole,
  newRole: AssignableRole,
): MembershipAction {
  if (actorUserId === targetUserId) {
    return { allowed: false, reason: "SELF_MODIFICATION" };
  }
  const targetCheck = canManageTargetRole(actorRole, currentTargetRole);
  if (!targetCheck.allowed) return targetCheck;
  return canAssignRole(actorRole, newRole);
}

/** Check for removing an existing member. */
export function canRemoveMember(
  actorRole: ProjectRole,
  actorUserId: string,
  targetUserId: string,
  currentTargetRole: ProjectRole,
): MembershipAction {
  if (actorUserId === targetUserId) {
    return { allowed: false, reason: "SELF_MODIFICATION" };
  }
  return canManageTargetRole(actorRole, currentTargetRole);
}
