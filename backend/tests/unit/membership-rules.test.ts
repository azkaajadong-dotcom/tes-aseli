import { describe, expect, it } from "vitest";
import {
  canAssignRole,
  canChangeMemberRole,
  canManageTargetRole,
  canRemoveMember,
  isManagerRole,
} from "@/lib/auth/membership-rules";

describe("membership rules", () => {
  it("identifies manager roles", () => {
    expect(isManagerRole("owner")).toBe(true);
    expect(isManagerRole("admin")).toBe(true);
    expect(isManagerRole("editor")).toBe(false);
    expect(isManagerRole("viewer")).toBe(false);
  });

  describe("canAssignRole", () => {
    it("owner can assign admin, editor and viewer", () => {
      for (const role of ["admin", "editor", "viewer"] as const) {
        expect(canAssignRole("owner", role)).toEqual({ allowed: true });
      }
    });

    it("admin can assign editor and viewer but not admin", () => {
      expect(canAssignRole("admin", "editor")).toEqual({ allowed: true });
      expect(canAssignRole("admin", "viewer")).toEqual({ allowed: true });
      expect(canAssignRole("admin", "admin")).toEqual({
        allowed: false,
        reason: "ROLE_NOT_BELOW_ACTOR",
      });
    });

    it("admin and owner can never assign owner", () => {
      expect(canAssignRole("admin", "owner" as never)).toEqual({
        allowed: false,
        reason: "ROLE_NOT_ASSIGNABLE",
      });
      expect(canAssignRole("owner", "owner" as never)).toEqual({
        allowed: false,
        reason: "ROLE_NOT_ASSIGNABLE",
      });
    });

    it("editors and viewers cannot assign any role", () => {
      expect(canAssignRole("editor", "viewer")).toEqual({
        allowed: false,
        reason: "NOT_MANAGER",
      });
      expect(canAssignRole("viewer", "viewer")).toEqual({
        allowed: false,
        reason: "NOT_MANAGER",
      });
    });
  });

  describe("canManageTargetRole", () => {
    it("never allows managing the owner", () => {
      for (const actor of ["owner", "admin", "editor", "viewer"] as const) {
        expect(canManageTargetRole(actor, "owner").allowed).toBe(false);
      }
      // Managers get the specific reason; non-managers are rejected earlier.
      expect(canManageTargetRole("owner", "owner")).toEqual({
        allowed: false,
        reason: "TARGET_IS_OWNER",
      });
      expect(canManageTargetRole("admin", "owner")).toEqual({
        allowed: false,
        reason: "TARGET_IS_OWNER",
      });
    });

    it("requires the target to rank strictly below the actor", () => {
      expect(canManageTargetRole("owner", "admin")).toEqual({ allowed: true });
      expect(canManageTargetRole("admin", "admin")).toEqual({
        allowed: false,
        reason: "TARGET_NOT_BELOW_ACTOR",
      });
      expect(canManageTargetRole("admin", "editor")).toEqual({ allowed: true });
      expect(canManageTargetRole("admin", "viewer")).toEqual({ allowed: true });
    });
  });

  describe("canChangeMemberRole", () => {
    it("forbids changing your own role", () => {
      expect(canChangeMemberRole("owner", "u1", "u1", "owner", "admin")).toEqual({
        allowed: false,
        reason: "SELF_MODIFICATION",
      });
      expect(canChangeMemberRole("admin", "u2", "u2", "admin", "viewer")).toEqual({
        allowed: false,
        reason: "SELF_MODIFICATION",
      });
    });

    it("allows admin to demote an editor", () => {
      expect(
        canChangeMemberRole("admin", "u-admin", "u-editor", "editor", "viewer"),
      ).toEqual({ allowed: true });
    });

    it("forbids admin from touching the owner or another admin", () => {
      expect(
        canChangeMemberRole("admin", "u-admin", "u-owner", "owner", "viewer"),
      ).toEqual({ allowed: false, reason: "TARGET_IS_OWNER" });
      expect(
        canChangeMemberRole("admin", "u-admin", "u-admin2", "admin", "viewer"),
      ).toEqual({ allowed: false, reason: "TARGET_NOT_BELOW_ACTOR" });
    });

    it("forbids an owner from promoting a member to owner", () => {
      expect(
        canChangeMemberRole("owner", "u-owner", "u-admin", "admin", "owner" as never),
      ).toEqual({ allowed: false, reason: "ROLE_NOT_ASSIGNABLE" });
    });
  });

  describe("canRemoveMember", () => {
    it("allows owner to remove an admin", () => {
      expect(canRemoveMember("owner", "u-owner", "u-admin", "admin")).toEqual({
        allowed: true,
      });
    });

    it("forbids removing the owner", () => {
      expect(canRemoveMember("admin", "u-admin", "u-owner", "owner")).toEqual({
        allowed: false,
        reason: "TARGET_IS_OWNER",
      });
    });

    it("forbids self-removal through ordinary removal", () => {
      expect(canRemoveMember("admin", "u-admin", "u-admin", "admin")).toEqual({
        allowed: false,
        reason: "SELF_MODIFICATION",
      });
    });
  });
});
