import type { Role } from "./types";

/**
 * Frontend capability model — mirrors the backend role matrix exactly
 * (backend/src/lib/auth/roles.ts). The backend is the enforcement point;
 * this matrix only decides what the UI offers.
 *
 * Backend permissions:
 *   project:read   owner/admin/editor/viewer
 *   content:read   owner/admin/editor/viewer
 *   member:read    owner/admin/editor/viewer
 *   comment:write  owner/admin/editor/viewer
 *   content:write  owner/admin/editor
 *   ai:invoke      owner/admin/editor
 *   project:update owner/admin
 *   member:manage  owner/admin
 *   project:delete owner
 *
 * The former local-only "researcher" role does not exist in the backend and
 * has been removed.
 */
export type Capability =
  | "view"
  | "comment"
  | "edit-idea"
  | "manage-references"
  | "create-concepts"
  | "record-decisions"
  | "add-evidence"
  | "evaluate"
  | "edit-blueprint"
  | "export"
  | "invite"
  | "manage-roles"
  | "manage-project"
  | "delete-project";

export const CAPABILITY_LABELS: Record<Capability, string> = {
  view: "View the project",
  comment: "Comment",
  "edit-idea": "Edit the idea",
  "manage-references": "Add and edit references",
  "create-concepts": "Create and edit concepts",
  "record-decisions": "Record decisions",
  "add-evidence": "Add evidence",
  evaluate: "Evaluate concepts",
  "edit-blueprint": "Edit the blueprint",
  export: "Export",
  invite: "Add members",
  "manage-roles": "Change roles",
  "manage-project": "Change project settings",
  "delete-project": "Delete the project",
};

const ALL = Object.keys(CAPABILITY_LABELS) as Capability[];

/** content:write + member:manage + project:update (owner, admin). */
const MANAGER: Capability[] = [
  "view",
  "comment",
  "edit-idea",
  "manage-references",
  "create-concepts",
  "record-decisions",
  "add-evidence",
  "evaluate",
  "edit-blueprint",
  "export",
  "invite",
  "manage-roles",
  "manage-project",
];

/** content:write (editor) — no membership/project management. */
const EDITOR: Capability[] = [
  "view",
  "comment",
  "edit-idea",
  "manage-references",
  "create-concepts",
  "record-decisions",
  "add-evidence",
  "evaluate",
  "edit-blueprint",
  "export",
];

/** content:read + comment:write (viewer) — read and comment only. */
const VIEWER: Capability[] = ["view", "comment", "export"];

export const ROLE_CAPABILITIES: Record<Role, Capability[]> = {
  owner: ALL,
  admin: MANAGER,
  editor: EDITOR,
  viewer: VIEWER,
};

export const ROLE_INFO: Record<Role, { label: string; description: string }> = {
  owner: { label: "Owner", description: "Full control, including deleting the project. One per project." },
  admin: { label: "Admin", description: "Manages people, roles and settings, and can edit everything." },
  editor: { label: "Editor", description: "Develops the idea: concepts, decisions, evidence and the blueprint." },
  viewer: { label: "Viewer", description: "Can view and comment, but not change content." },
};

export const ASSIGNABLE_ROLES: Exclude<Role, "owner">[] = ["admin", "editor", "viewer"];

export function can(role: Role | null | undefined, capability: Capability) {
  if (!role) return false;
  return ROLE_CAPABILITIES[role].includes(capability);
}

/** Roles the actor may assign (strictly below their own rank; mirrors backend membership rules). */
export function assignableRolesFor(actorRole: Role | null | undefined): Exclude<Role, "owner">[] {
  if (!actorRole) return [];
  if (actorRole === "owner") return ["admin", "editor", "viewer"];
  if (actorRole === "admin") return ["editor", "viewer"];
  return [];
}
