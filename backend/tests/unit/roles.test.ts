import { describe, expect, it } from "vitest";
import {
  PROJECT_ROLES,
  roleAtLeast,
  roleHasPermission,
  isProjectRole,
} from "@/lib/auth/roles";

describe("project roles", () => {
  it("defines the four roles in hierarchy order", () => {
    expect(PROJECT_ROLES).toEqual(["owner", "admin", "editor", "viewer"]);
  });

  it("recognises valid roles and rejects unknown ones", () => {
    expect(isProjectRole("owner")).toBe(true);
    expect(isProjectRole("viewer")).toBe(true);
    expect(isProjectRole("superadmin")).toBe(false);
    expect(isProjectRole(null)).toBe(false);
  });

  it("maps capabilities to the correct roles", () => {
    // viewer: read-only
    expect(roleHasPermission("viewer", "content:read")).toBe(true);
    expect(roleHasPermission("viewer", "content:write")).toBe(false);
    expect(roleHasPermission("viewer", "comment:write")).toBe(true);

    // editor: content write, no member management
    expect(roleHasPermission("editor", "content:write")).toBe(true);
    expect(roleHasPermission("editor", "ai:invoke")).toBe(true);
    expect(roleHasPermission("editor", "member:manage")).toBe(false);

    // admin: manage settings/members, cannot delete project
    expect(roleHasPermission("admin", "member:manage")).toBe(true);
    expect(roleHasPermission("admin", "project:update")).toBe(true);
    expect(roleHasPermission("admin", "project:delete")).toBe(false);

    // owner: everything
    expect(roleHasPermission("owner", "project:delete")).toBe(true);
  });

  it("denies every permission for a missing role", () => {
    expect(roleHasPermission(null, "content:read")).toBe(false);
    expect(roleHasPermission(undefined, "content:write")).toBe(false);
  });

  it("compares roles by rank", () => {
    expect(roleAtLeast("admin", "editor")).toBe(true);
    expect(roleAtLeast("editor", "admin")).toBe(false);
    expect(roleAtLeast("owner", "owner")).toBe(true);
    expect(roleAtLeast(null, "viewer")).toBe(false);
  });
});
