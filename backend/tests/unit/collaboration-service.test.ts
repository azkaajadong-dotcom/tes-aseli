import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import {
  createCommentSchema,
  listActivityQuerySchema,
  listProjectCommentsQuerySchema,
  updateCommentSchema,
  activitySummaryQuerySchema,
} from "@/schemas/collaboration.schema";

/**
 * Unit tests for Phase 8 collaboration schemas and service authorization rules
 * (mocked repositories). Real DB/RLS/trigger behaviour is covered by
 * tests/integration/api-collaboration.test.ts.
 */

const requireProjectPermission = vi.fn();
const insertComment = vi.fn();
const findCommentById = vi.fn();
const listCommentsForProject = vi.fn();
const updateCommentBody = vi.fn();
const deleteCommentById = vi.fn();
const listActivityForProject = vi.fn();
const listProjectContributors = vi.fn();
const getProjectActivitySummary = vi.fn();

vi.mock("@/lib/auth/authorization", () => ({
  requireProjectPermission: (...args: unknown[]) => requireProjectPermission(...args),
  getProjectMembership: vi.fn(),
}));
vi.mock("@/repositories/collaboration.repository", () => ({
  insertComment: (...args: unknown[]) => insertComment(...args),
  findCommentById: (...args: unknown[]) => findCommentById(...args),
  listCommentsForProject: (...args: unknown[]) => listCommentsForProject(...args),
  updateCommentBody: (...args: unknown[]) => updateCommentBody(...args),
  deleteCommentById: (...args: unknown[]) => deleteCommentById(...args),
  listActivityForProject: (...args: unknown[]) => listActivityForProject(...args),
  listProjectContributors: (...args: unknown[]) => listProjectContributors(...args),
  getProjectActivitySummary: (...args: unknown[]) => getProjectActivitySummary(...args),
}));

const user = { id: "user-1" } as User;
const supabase = {
  from: vi.fn(() => {
    throw new Error("direct table access not expected for project targets");
  }),
} as unknown as AppSupabaseClient;

function comment(overrides: Record<string, unknown> = {}) {
  return {
    id: "comment-1",
    projectId: "project-1",
    targetType: "project",
    targetId: "project-1",
    parentCommentId: null,
    authorId: "user-1",
    author: { displayName: "User", avatarUrl: null },
    body: "Hello",
    createdAt: "t",
    updatedAt: "t",
    ...overrides,
  };
}

describe("collaboration schemas", () => {
  it("validates comments strictly and requires target type/id together in list filters", () => {
    expect(
      createCommentSchema.parse({
        targetType: "project",
        targetId: "00000000-0000-4000-8000-000000000001",
        body: "  hello  ",
      }).body,
    ).toBe("hello");
    expect(
      createCommentSchema.safeParse({
        targetType: "bogus",
        targetId: "00000000-0000-4000-8000-000000000001",
        body: "x",
      }).success,
    ).toBe(false);
    expect(
      createCommentSchema.safeParse({
        targetType: "project",
        targetId: "00000000-0000-4000-8000-000000000001",
        body: "   ",
      }).success,
    ).toBe(false);
    expect(
      createCommentSchema.safeParse({
        targetType: "project",
        targetId: "00000000-0000-4000-8000-000000000001",
        body: "x",
        authorId: "someone-else",
      }).success,
    ).toBe(false);
    expect(createCommentSchema.safeParse({ targetType: "project", targetId: "x", body: "y" }).success).toBe(false);
    expect(updateCommentSchema.safeParse({ body: "edited" }).success).toBe(true);
    expect(updateCommentSchema.safeParse({ body: "edited", authorId: "x" }).success).toBe(false);
    expect(listProjectCommentsQuerySchema.safeParse({ targetType: "project" }).success).toBe(false);
    expect(listProjectCommentsQuerySchema.safeParse({ targetId: "00000000-0000-4000-8000-000000000001" }).success).toBe(false);
    expect(
      listProjectCommentsQuerySchema.safeParse({
        targetType: "project",
        targetId: "00000000-0000-4000-8000-000000000001",
      }).success,
    ).toBe(true);
  });

  it("validates activity query filters and summary window", () => {
    expect(listActivityQuerySchema.parse({}).order).toBe("desc");
    expect(listActivityQuerySchema.safeParse({ since: "not-a-date" }).success).toBe(false);
    expect(listActivityQuerySchema.safeParse({ unknown: 1 }).success).toBe(false);
    expect(activitySummaryQuerySchema.parse({}).days).toBe(7);
    expect(activitySummaryQuerySchema.safeParse({ days: 0 }).success).toBe(false);
    expect(activitySummaryQuerySchema.safeParse({ days: 91 }).success).toBe(false);
  });
});

describe("collaboration service (mocked)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireProjectPermission.mockResolvedValue({ projectId: "project-1", userId: "user-1", role: "editor" });
    insertComment.mockResolvedValue(comment());
    findCommentById.mockResolvedValue(comment());
    listCommentsForProject.mockResolvedValue({ comments: [comment()], total: 1 });
    updateCommentBody.mockResolvedValue(comment({ body: "edited" }));
    deleteCommentById.mockResolvedValue(true);
    listActivityForProject.mockResolvedValue({ entries: [], total: 0 });
    listProjectContributors.mockResolvedValue([]);
    getProjectActivitySummary.mockResolvedValue({
      projectId: "project-1",
      since: "s",
      total: 0,
      latestActivityAt: null,
      byAction: [],
      byActor: [],
    });
  });

  it("always uses the session user as comment author", async () => {
    const { createComment } = await import("@/services/collaboration.service");
    await createComment(supabase, user, "project-1", {
      targetType: "project",
      targetId: "project-1",
      body: "Hello",
    });
    expect(requireProjectPermission).toHaveBeenCalledWith(supabase, user, "project-1", "comment:write");
    expect(insertComment).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        project_id: "project-1",
        author_id: "user-1",
        target_type: "project",
        target_id: "project-1",
      }),
    );
  });

  it("rejects a project target that is not the route project without querying", async () => {
    const { createComment } = await import("@/services/collaboration.service");
    await expect(
      createComment(supabase, user, "project-1", {
        targetType: "project",
        targetId: "00000000-0000-4000-8000-000000000002",
        body: "Hi",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(insertComment).not.toHaveBeenCalled();
  });

  it("allows the author or a manager to edit, and forbids other members", async () => {
    const { updateComment } = await import("@/services/collaboration.service");
    // Author (editor role) edits own comment.
    await updateComment(supabase, user, "comment-1", { body: "edited" });
    expect(updateCommentBody).toHaveBeenCalledWith(supabase, "comment-1", "edited");

    // Another editor who is not the author is forbidden.
    findCommentById.mockResolvedValueOnce(comment({ authorId: "other-user" }));
    await expect(
      updateComment(supabase, user, "comment-1", { body: "edited" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // A manager (owner/admin) may edit someone else's comment.
    findCommentById.mockResolvedValueOnce(comment({ authorId: "other-user" }));
    requireProjectPermission.mockResolvedValueOnce({ projectId: "project-1", userId: "user-1", role: "admin" });
    await updateComment(supabase, user, "comment-1", { body: "moderated" });
    expect(updateCommentBody).toHaveBeenLastCalledWith(supabase, "comment-1", "moderated");
  });

  it("returns NOT_FOUND for a comment in a project the caller cannot see", async () => {
    const { deleteComment } = await import("@/services/collaboration.service");
    findCommentById.mockResolvedValueOnce(null);
    await expect(deleteComment(supabase, user, "missing")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(deleteCommentById).not.toHaveBeenCalled();
  });

  it("computes the activity summary window from days and passes it to the RPC", async () => {
    const { getActivitySummary } = await import("@/services/collaboration.service");
    const before = Date.now();
    await getActivitySummary(supabase, user, "project-1", { days: 3 });
    expect(requireProjectPermission).toHaveBeenCalledWith(supabase, user, "project-1", "content:read");
    const sinceArg = getProjectActivitySummary.mock.calls[0]![2] as string;
    const delta = before - new Date(sinceArg).getTime();
    expect(delta).toBeGreaterThanOrEqual(3 * 24 * 60 * 60 * 1000 - 2000);
    expect(delta).toBeLessThanOrEqual(3 * 24 * 60 * 60 * 1000 + 2000);
  });
});
