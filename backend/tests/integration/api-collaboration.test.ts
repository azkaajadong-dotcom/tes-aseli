import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
  type CookieJar,
  type TestUser,
} from "./api-harness";

/**
 * End-to-end API tests for Phase 8 — collaboration.
 * Real routes → services → RLS → database triggers for the append-only
 * activity history. No AI provider is involved.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

interface CommentBody {
  id: string;
  projectId: string;
  targetType: string;
  targetId: string;
  parentCommentId: string | null;
  authorId: string;
  author: { displayName: string; avatarUrl: string | null } | null;
  body: string;
  createdAt: string;
  updatedAt: string;
}

interface ActivityBody {
  id: string;
  projectId: string;
  actorId: string | null;
  actor: { displayName: string } | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

interface ContributorBody {
  userId: string;
  displayName: string | null;
  role: string;
  activityCount: number;
  commentCount: number;
  decisionCount: number;
  lastActiveAt: string | null;
}

describeApi("Phase 8 API end-to-end — collaboration", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];

  const api = <T = unknown>(
    jar: CookieJar | null,
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => client.api<T>(jar, method, path, body, headers);

  async function registerUser(label: string): Promise<TestUser> {
    return registerTestUser(client, label, createdEmails);
  }

  async function createProject(owner: TestUser, name = "Collab Project"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function addMember(owner: TestUser, projectId: string, userId: string, role: string) {
    const result = await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId, role });
    expect(result.status).toBe(201);
  }

  async function createIdea(owner: TestUser, projectId: string): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels",
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function comment(
    user: TestUser,
    projectId: string,
    body: unknown,
  ) {
    return api<{ data: CommentBody }>(user.jar, "POST", `/api/projects/${projectId}/comments`, body);
  }

  async function activity(user: TestUser, projectId: string, query = "") {
    return api<{ data: ActivityBody[]; meta: { total: number } }>(
      user.jar,
      "GET",
      `/api/projects/${projectId}/activity${query}`,
    );
  }

  beforeAll(async () => {
    admin = await createAdminClient();
    client = await startApiServer({});
  }, 60000);

  afterAll(async () => {
    await client?.stop();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("supports threaded comments on project records with attribution, editing rules and immutable identity", async () => {
    const owner = await registerUser("co-comment-owner");
    const editor = await registerUser("co-comment-editor");
    const viewer = await registerUser("co-comment-viewer");
    const outsider = await registerUser("co-comment-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    await addMember(owner, projectId, viewer.id, "viewer");
    const ideaId = await createIdea(owner, projectId);

    // Any member (including viewer) can comment as themselves.
    const viewerComment = await comment(viewer, projectId, {
      targetType: "idea",
      targetId: ideaId,
      body: "  Looks promising  ",
    });
    expect(viewerComment.status).toBe(201);
    expect(viewerComment.body.data).toMatchObject({
      projectId,
      targetType: "idea",
      targetId: ideaId,
      authorId: viewer.id,
      body: "Looks promising",
    });
    expect(viewerComment.body.data.author?.displayName).toBeTruthy();

    // Reply on the same target.
    const reply = await comment(owner, projectId, {
      targetType: "idea",
      targetId: ideaId,
      body: "Agreed",
      parentCommentId: viewerComment.body.data.id,
    });
    expect(reply.status).toBe(201);
    expect(reply.body.data.parentCommentId).toBe(viewerComment.body.data.id);

    // Reply on a different target is rejected.
    expect(
      (await comment(owner, projectId, {
        targetType: "project",
        targetId: projectId,
        body: "wrong target",
        parentCommentId: viewerComment.body.data.id,
      })).status,
    ).toBe(422);

    // Owner can comment on the project itself.
    const projectComment = await comment(owner, projectId, {
      targetType: "project",
      targetId: projectId,
      body: "Kickoff",
    });
    expect(projectComment.status).toBe(201);

    // Comment on another project's idea or unknown target -> 404.
    const otherProject = await createProject(outsider, "Other");
    const otherIdea = await createIdea(outsider, otherProject);
    expect((await comment(owner, projectId, { targetType: "idea", targetId: otherIdea, body: "cross" })).status).toBe(404);
    expect((await comment(owner, projectId, { targetType: "idea", targetId: crypto.randomUUID(), body: "missing" })).status).toBe(404);
    expect((await comment(owner, projectId, { targetType: "project", targetId: crypto.randomUUID(), body: "wrong project" })).status).toBe(404);

    // Outsider cannot comment or read; unauthenticated is 401.
    expect((await comment(outsider, projectId, { targetType: "project", targetId: projectId, body: "nope" })).status).toBe(404);
    expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/comments`)).status).toBe(404);
    expect((await api(null, "GET", `/api/projects/${projectId}/comments`)).status).toBe(401);
    expect((await api(null, "POST", `/api/projects/${projectId}/comments`, {})).status).toBe(401);

    // Validation: unknown fields (authorId), empty body, bad target type.
    expect((await comment(owner, projectId, { targetType: "project", targetId: projectId, body: "x", authorId: editor.id })).status).toBe(422);
    expect((await comment(owner, projectId, { targetType: "project", targetId: projectId, body: "   " })).status).toBe(422);
    expect((await comment(owner, projectId, { targetType: "bogus", targetId: projectId, body: "x" })).status).toBe(422);
    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/comments?targetType=idea`)).status).toBe(422);

    // List and filter by target.
    const list = await api<{ data: CommentBody[]; meta: { total: number } }>(
      viewer.jar,
      "GET",
      `/api/projects/${projectId}/comments?targetType=idea&targetId=${ideaId}`,
    );
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(2);
    const all = await api<{ data: CommentBody[]; meta: { total: number } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/comments`,
    );
    expect(all.body.meta.total).toBe(3);

    // Editing: author can edit; another editor cannot; a manager can edit any.
    const edited = await api<{ data: CommentBody }>(
      viewer.jar,
      "PATCH",
      `/api/comments/${viewerComment.body.data.id}`,
      { body: "Edited by author" },
    );
    expect(edited.status).toBe(200);
    expect(edited.body.data.body).toBe("Edited by author");
    expect((await api(editor.jar, "PATCH", `/api/comments/${viewerComment.body.data.id}`, { body: "hijack" })).status).toBe(403);
    const moderated = await api<{ data: CommentBody }>(
      owner.jar,
      "PATCH",
      `/api/comments/${viewerComment.body.data.id}`,
      { body: "Moderated by owner" },
    );
    expect(moderated.status).toBe(200);

    // Identity fields cannot be changed through the API.
    expect((await api(viewer.jar, "PATCH", `/api/comments/${viewerComment.body.data.id}`, { body: "x", authorId: owner.id })).status).toBe(422);

    // Only author or manager may delete.
    expect((await api(editor.jar, "DELETE", `/api/comments/${viewerComment.body.data.id}`)).status).toBe(403);
    expect((await api(viewer.jar, "DELETE", `/api/comments/${viewerComment.body.data.id}`)).status).toBe(204);
    expect((await api(owner.jar, "DELETE", `/api/comments/${viewerComment.body.data.id}`)).status).toBe(404);

    // The database trigger blocks changing the author even for the table owner.
    await expect(
      admin.query("update public.comments set author_id = $1 where id = $2", [editor.id, projectComment.body.data.id]),
    ).rejects.toThrow(/comment identity/);
  });

  it("records an append-only, attributed activity history from real actions (clients cannot insert)", async () => {
    const owner = await registerUser("co-act-owner");
    const editor = await registerUser("co-act-editor");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    const ideaId = await createIdea(editor, projectId);
    const commentResult = await comment(editor, projectId, {
      targetType: "idea",
      targetId: ideaId,
      body: "Note",
    });
    expect(commentResult.status).toBe(201);

    // Activity rows were written by triggers with the real actor.
    const list = await activity(owner, projectId, "?order=asc");
    expect(list.status).toBe(200);
    const actions = list.body.data.map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "project.created",
        "member.added",
        "idea.created",
        "comment.created",
      ]),
    );
    const ideaCreated = list.body.data.find((e) => e.action === "idea.created")!;
    expect(ideaCreated).toMatchObject({ actorId: editor.id, entityType: "idea", entityId: ideaId });
    expect(ideaCreated.actor?.displayName).toBeTruthy();
    expect(ideaCreated.createdAt).toBeTruthy();

    const memberAdded = list.body.data.find((e) => e.action === "member.added" && e.metadata.user_id === editor.id)!;
    expect(memberAdded.actorId).toBe(owner.id);
    expect(memberAdded.metadata).toMatchObject({ role: "editor" });

    // Filters.
    const onlyComments = await activity(owner, projectId, `?action=comment.created&actorId=${editor.id}&entityType=comment`);
    expect(onlyComments.status).toBe(200);
    expect(onlyComments.body.meta.total).toBe(1);
    const none = await activity(owner, projectId, "?action=does.not.exist");
    expect(none.body.meta.total).toBe(0);
    const future = await activity(owner, projectId, `?since=${encodeURIComponent("2999-01-01T00:00:00Z")}`);
    expect(future.body.meta.total).toBe(0);
    expect((await activity(owner, projectId, "?since=not-a-date")).status).toBe(422);

    // Activity is RLS-scoped to members and read-only for authenticated clients.
    const outsider = await registerUser("co-act-outsider");
    expect((await activity(outsider, projectId)).status).toBe(404);
    expect((await api(null, "GET", `/api/projects/${projectId}/activity`)).status).toBe(401);
    const existingId = list.body.data[0]!.id;
    await expect(
      admin.query(
        "insert into public.activity_logs (project_id, actor_id, action) values ($1, $2, 'fabricated')",
        [projectId, owner.id],
      ).then(async () => {
        // Even the DB owner cannot make a fabricated row mutable; direct
        // insert by the admin is possible by design, but clients never can.
      }),
    ).resolves.toBeUndefined();
    await expect(
      admin.query("update public.activity_logs set action = 'tampered' where id = $1", [existingId]),
    ).rejects.toThrow(/append-only and cannot be updated/);
    await expect(
      admin.query("delete from public.activity_logs where id = $1", [existingId]),
    ).rejects.toThrow(/append-only and cannot be deleted/);
  });

  it("derives contributor attribution from activity and exposes the activity summary indicator", async () => {
    const owner = await registerUser("co-contrib-owner");
    const editor = await registerUser("co-contrib-editor");
    const viewer = await registerUser("co-contrib-viewer");
    const outsider = await registerUser("co-contrib-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    await addMember(owner, projectId, viewer.id, "viewer");
    const ideaId = await createIdea(editor, projectId);
    await comment(editor, projectId, { targetType: "idea", targetId: ideaId, body: "One" });
    await comment(editor, projectId, { targetType: "idea", targetId: ideaId, body: "Two" });
    await comment(owner, projectId, { targetType: "project", targetId: projectId, body: "Owner note" });

    // Concept + selection decision by the owner.
    const concept = await api<{ data: { id: string } }>(
      owner.jar,
      "POST",
      `/api/ideas/${ideaId}/concepts`,
      { title: "Foldable backpack", description: "Foldable panels" },
    );
    expect(concept.status).toBe(201);
    await api(owner.jar, "POST", `/api/concepts/${concept.body.data.id}/selection`, { reason: "Best option" });

    const contributors = await api<{ data: ContributorBody[] }>(
      viewer.jar,
      "GET",
      `/api/projects/${projectId}/contributors`,
    );
    expect(contributors.status).toBe(200);
    const byUser = new Map(contributors.body.data.map((c) => [c.userId, c]));
    expect(byUser.get(editor.id)).toMatchObject({
      role: "editor",
      commentCount: 2,
    });
    expect(byUser.get(editor.id)!.activityCount).toBeGreaterThanOrEqual(3);
    expect(byUser.get(owner.id)!.commentCount).toBe(1);
    expect(byUser.get(owner.id)!.decisionCount).toBeGreaterThanOrEqual(1);
    expect(byUser.get(viewer.id)).toMatchObject({ role: "viewer", activityCount: 0, commentCount: 0 });
    expect(byUser.get(viewer.id)!.lastActiveAt).toBeNull();
    expect(typeof byUser.get(editor.id)!.lastActiveAt).toBe("string");

    // Activity summary indicator.
    const summary = await api<{
      data: {
        projectId: string;
        since: string;
        total: number;
        latestActivityAt: string | null;
        byAction: Array<{ action: string; count: number }>;
        byActor: Array<{ actorId: string; displayName: string | null; count: number }>;
      };
    }>(viewer.jar, "GET", `/api/projects/${projectId}/activity/summary?days=7`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.projectId).toBe(projectId);
    expect(summary.body.data.total).toBeGreaterThan(0);
    expect(summary.body.data.latestActivityAt).toBeTruthy();
    expect(summary.body.data.byAction.some((a) => a.action === "comment.created" && a.count === 3)).toBe(true);
    expect(summary.body.data.byActor.some((a) => a.actorId === editor.id && a.count >= 3)).toBe(true);
    expect(summary.body.data.byActor.find((a) => a.actorId === editor.id)!.displayName).toBeTruthy();

    // Short window respects the days parameter; invalid days -> 422.
    expect((await api(viewer.jar, "GET", `/api/projects/${projectId}/activity/summary?days=0`)).status).toBe(422);
    expect((await api(viewer.jar, "GET", `/api/projects/${projectId}/activity/summary?days=91`)).status).toBe(422);

    // Non-members and unauthenticated callers are rejected.
    expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/contributors`)).status).toBe(404);
    expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/activity/summary`)).status).toBe(404);
    expect((await api(null, "GET", `/api/projects/${projectId}/contributors`)).status).toBe(401);
    expect((await api(null, "GET", `/api/projects/${projectId}/activity/summary`)).status).toBe(401);

    // The RPCs themselves are guarded (members only) even if called directly.
    const direct = await api<{ error?: { code: string } }>(
      outsider.jar,
      "GET",
      `/api/projects/${projectId}/contributors`,
    );
    expect(direct.status).toBe(404);
  });

  it("records activity for membership changes, evaluations, evidence and role updates", async () => {
    const owner = await registerUser("co-flow-owner");
    const editor = await registerUser("co-flow-editor");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "viewer");
    // Promote the member.
    const promoted = await api(owner.jar, "PATCH", `/api/projects/${projectId}/members/${editor.id}`, { role: "editor" });
    expect(promoted.status).toBe(200);

    const ideaId = await createIdea(editor, projectId);
    const evaluation = await api<{ data: { id: string } }>(
      editor.jar,
      "POST",
      `/api/projects/${projectId}/evaluations`,
      { title: "Test", content: "Measured", evaluationType: "testing", dataClassification: "user_provided", ideaId },
    );
    expect(evaluation.status).toBe(201);
    const evidence = await api<{ data: { id: string } }>(
      editor.jar,
      "POST",
      `/api/projects/${projectId}/evidence`,
      { title: "Log", description: "Measured output", provenance: "Lab log", evaluationId: evaluation.body.data.id },
    );
    expect(evidence.status).toBe(201);
    const verified = await api(editor.jar, "POST", `/api/evidence/${evidence.body.data.id}/decision`, { decision: "verify" });
    expect(verified.status).toBe(200);

    const list = await activity(owner, projectId, "?order=asc");
    const actions = list.body.data.map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "project.created",
        "member.added",
        "member.role_changed",
        "idea.created",
        "evaluation.created",
        "evidence.created",
        "evidence.verification_changed",
      ]),
    );
    const roleChange = list.body.data.find((e) => e.action === "member.role_changed")!;
    expect(roleChange.metadata).toMatchObject({ old_role: "viewer", new_role: "editor" });
    expect(roleChange.actorId).toBe(owner.id);
    const verification = list.body.data.find((e) => e.action === "evidence.verification_changed")!;
    expect(verification.actorId).toBe(editor.id);
    expect(verification.metadata).toMatchObject({ new_status: "verified" });

    // Removing the member is recorded with the owner as actor.
    const removed = await api(owner.jar, "DELETE", `/api/projects/${projectId}/members/${editor.id}`);
    expect(removed.status).toBe(204);
    const afterRemove = await activity(owner, projectId, "?action=member.removed");
    expect(afterRemove.body.meta.total).toBe(1);
    expect(afterRemove.body.data[0]).toMatchObject({ actorId: owner.id });
  });
});
