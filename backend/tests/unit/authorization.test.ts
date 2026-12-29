import { describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import {
  getProjectMembership,
  requireProjectPermission,
} from "@/lib/auth/authorization";

/**
 * Minimal fake of the supabase-js query builder chain used by
 * authorization.ts: .from().select().eq().eq().maybeSingle().
 */
function fakeSupabase(result: {
  data: { project_id: string; user_id: string; role: string } | null;
  error: unknown;
}): AppSupabaseClient {
  const maybeSingle = vi.fn().mockResolvedValue(result);
  const secondEq = vi.fn().mockReturnValue({ maybeSingle });
  const firstEq = vi.fn().mockReturnValue({ eq: secondEq });
  const select = vi.fn().mockReturnValue({ eq: firstEq });
  const from = vi.fn().mockReturnValue({ select });
  return { from } as unknown as AppSupabaseClient;
}

const user = { id: "user-1" } as User;

describe("project authorization", () => {
  it("returns membership when the user belongs to the project", async () => {
    const supabase = fakeSupabase({
      data: { project_id: "p1", user_id: "user-1", role: "editor" },
      error: null,
    });
    const membership = await getProjectMembership(supabase, "p1", "user-1");
    expect(membership).toEqual({
      projectId: "p1",
      userId: "user-1",
      role: "editor",
    });
  });

  it("returns null when the user is not a member (RLS hides the row)", async () => {
    const supabase = fakeSupabase({ data: null, error: null });
    expect(await getProjectMembership(supabase, "p1", "user-1")).toBeNull();
  });

  it("returns null on lookup errors and never fails open", async () => {
    const supabase = fakeSupabase({
      data: { project_id: "p1", user_id: "user-1", role: "owner" },
      error: { message: "boom" },
    });
    expect(await getProjectMembership(supabase, "p1", "user-1")).toBeNull();
  });

  it("throws NOT_FOUND for non-members", async () => {
    const supabase = fakeSupabase({ data: null, error: null });
    await expect(
      requireProjectPermission(supabase, user, "p1", "content:read"),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
  });

  it("throws FORBIDDEN when a viewer attempts a write", async () => {
    const supabase = fakeSupabase({
      data: { project_id: "p1", user_id: "user-1", role: "viewer" },
      error: null,
    });
    await expect(
      requireProjectPermission(supabase, user, "p1", "content:write"),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
  });

  it("allows an editor to write content", async () => {
    const supabase = fakeSupabase({
      data: { project_id: "p1", user_id: "user-1", role: "editor" },
      error: null,
    });
    await expect(
      requireProjectPermission(supabase, user, "p1", "content:write"),
    ).resolves.toMatchObject({ role: "editor" });
  });

  it("prevents an admin from deleting the project", async () => {
    const supabase = fakeSupabase({
      data: { project_id: "p1", user_id: "user-1", role: "admin" },
      error: null,
    });
    await expect(
      requireProjectPermission(supabase, user, "p1", "project:delete"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
