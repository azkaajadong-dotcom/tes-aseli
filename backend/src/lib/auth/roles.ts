/**
 * Project roles and their capabilities.
 *
 * Role hierarchy (most -> least privileged):
 *   owner > admin > editor > viewer
 *
 * These constants mirror the `public.project_role` enum and the SQL helpers in
 * supabase/migrations/20261227000009_auth_helpers.sql. Keep them in sync.
 */

export const PROJECT_ROLES = ["owner", "admin", "editor", "viewer"] as const;

export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const ROLE_RANK: Record<ProjectRole, number> = {
  owner: 4,
  admin: 3,
  editor: 2,
  viewer: 1,
};

export type ProjectPermission =
  | "project:read"
  | "project:update"
  | "project:delete"
  | "member:read"
  | "member:manage"
  | "content:read"
  | "content:write"
  | "comment:write"
  | "ai:invoke";

const PERMISSION_ROLES: Record<ProjectPermission, readonly ProjectRole[]> = {
  "project:read": ["owner", "admin", "editor", "viewer"],
  "content:read": ["owner", "admin", "editor", "viewer"],
  "member:read": ["owner", "admin", "editor", "viewer"],
  "comment:write": ["owner", "admin", "editor", "viewer"],
  "content:write": ["owner", "admin", "editor"],
  "ai:invoke": ["owner", "admin", "editor"],
  "project:update": ["owner", "admin"],
  "member:manage": ["owner", "admin"],
  "project:delete": ["owner"],
};

/** True when `role` grants `permission`. Unknown roles grant nothing. */
export function roleHasPermission(
  role: ProjectRole | null | undefined,
  permission: ProjectPermission,
): boolean {
  if (!role) return false;
  return PERMISSION_ROLES[permission].includes(role);
}

/** True when `role` is at least as privileged as `minimum`. */
export function roleAtLeast(
  role: ProjectRole | null | undefined,
  minimum: ProjectRole,
): boolean {
  if (!role) return false;
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

export function isProjectRole(value: unknown): value is ProjectRole {
  return (
    typeof value === "string" &&
    (PROJECT_ROLES as readonly string[]).includes(value)
  );
}
