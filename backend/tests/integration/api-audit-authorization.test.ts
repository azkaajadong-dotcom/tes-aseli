import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
  type TestUser,
} from "./api-harness";

/**
 * Phase P — server-side authorization for audit / history / ledger endpoints.
 *
 * Every audit-related read endpoint must:
 *   401 UNAUTHENTICATED without a session,
 *   404 NOT_FOUND for a signed-in non-member (no existence leak),
 *   200 for a project viewer (content:read — read-only members may read the
 *       audited history),
 *   422 on invalid query input.
 * Every audit-decision write endpoint must:
 *   401 anonymous, 404 outsider, 403 viewer (content:write, editor+).
 *
 * The activity/ledger rows are produced by real actions or privileged fixtures;
 * none of the assertions rely on client-supplied identity.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

describeApi("Phase P — audit endpoint authorization", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];

  let owner: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let projectId: string;
  let ideaId: string;
  let referenceId: string;
  let elementId: string;
  let conceptId: string;
  let analysisId: string;
  let blueprintId: string;
  let lineageNodeId: string;

  const api = <T = unknown>(
    jar: TestUser["jar"] | null,
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => client.api<T>(jar, method, path, body, headers);

  beforeAll(async () => {
    admin = await createAdminClient();
    client = await startApiServer();
    owner = await registerTestUser(client, "audit-owner", createdEmails);
    viewer = await registerTestUser(client, "audit-viewer", createdEmails);
    outsider = await registerTestUser(client, "audit-outsider", createdEmails);

    const project = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Audit Auth Project" });
    expect(project.status).toBe(201);
    projectId = project.body.data.id;
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: viewer.id, role: "viewer" })).status).toBe(201);

    const idea = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Audit idea",
      rawIdea: "An idea for audit authorization tests",
    });
    expect(idea.status).toBe(201);
    ideaId = idea.body.data.id;

    const reference = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Audit reference",
      sourceType: "web",
      sourceUrl: "https://example.org/audit",
    });
    expect(reference.status).toBe(201);
    referenceId = reference.body.data.id;

    const element = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/references/${referenceId}/elements`, {
      label: "Audit element",
      elementType: "other",
      content: "Element for audit tests",
    });
    expect(element.status).toBe(201);
    elementId = element.body.data.id;

    const concept = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
      title: "Audit concept",
      description: "Concept for audit tests",
    });
    expect(concept.status).toBe(201);
    conceptId = concept.body.data.id;

    // Immutable analysis run fixture (privileged insert; verifies as a stored
    // AI suggestion): the analysis id backs the review history endpoint.
    const version = await admin.query<{ id: string }>(
      "select id from public.idea_versions where idea_id = $1 order by version_number desc limit 1",
      [ideaId],
    );
    const inserted = await admin.query<{ id: string }>(
      `insert into public.idea_analyses
         (project_id, idea_id, idea_version_id, created_by, analysis_type, origin, output, prompt_id, prompt_version, model_id)
       values ($1, $2, $3, $4, 'idea_analysis', 'ai_suggestion', '{}'::jsonb, 'idea.analysis', '3.0.0', 'mock/balanced')
       returning id`,
      [projectId, ideaId, version.rows[0]!.id, owner.id],
    );
    analysisId = inserted.rows[0]!.id;

    const blueprint = await api<{ data: { blueprint: { id: string } } }>(owner.jar, "POST", `/api/projects/${projectId}/blueprints`, {
      title: "Audit blueprint",
    });
    expect(blueprint.status).toBe(201);
    blueprintId = blueprint.body.data.blueprint.id;

    const graph = await api<{ data: { nodes: Array<{ id: string }> } }>(owner.jar, "GET", `/api/projects/${projectId}/lineage`);
    expect(graph.status).toBe(200);
    lineageNodeId = graph.body.data.nodes[0]!.id;
  }, 90000);

  afterAll(async () => {
    await client?.stop();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("protects every audit/history read endpoint: 401 anonymous, 404 non-member, 200 viewer, 422 invalid input", async () => {
    const reads: Array<{ path: string; viewerAllowed?: boolean }> = [
      { path: `/api/projects/${projectId}/activity` },
      { path: `/api/projects/${projectId}/activity/summary?days=7` },
      { path: `/api/projects/${projectId}/contributors` },
      { path: `/api/projects/${projectId}/lineage` },
      { path: `/api/projects/${projectId}/lineage/path?from=${lineageNodeId}&to=${lineageNodeId}` },
      { path: `/api/analyses/${analysisId}/reviews` },
      { path: `/api/concepts/${conceptId}/reviews` },
      { path: `/api/elements/${elementId}/reviews` },
      { path: `/api/ideas/${ideaId}/analysis` },
      { path: `/api/ideas/${ideaId}/problem-identification` },
      { path: `/api/ideas/${ideaId}/dna` },
      { path: `/api/references/${referenceId}/extractions` },
      { path: `/api/projects/${projectId}/references/discover` },
      { path: `/api/elements/${elementId}/transformations` },
      { path: `/api/concepts/${conceptId}/evaluations/suggest` },
      { path: `/api/projects/${projectId}/assistant` },
      { path: `/api/projects/${projectId}/blueprints` },
      { path: `/api/blueprints/${blueprintId}` },
      { path: `/api/projects/${projectId}/decisions` },
      { path: `/api/projects/${projectId}/comments` },
      { path: `/api/projects/${projectId}/evaluations` },
      { path: `/api/projects/${projectId}/evidence` },
      { path: `/api/projects/${projectId}/assumptions` },
      { path: `/api/projects/${projectId}/evaluation-criteria` },
      { path: `/api/projects/${projectId}/elements` },
      { path: `/api/projects/${projectId}/members` },
    ];

    for (const { path } of reads) {
      const anon = await api(null, "GET", path);
      expect(anon.status, `anonymous ${path}`).toBe(401);
      const out = await api(outsider.jar, "GET", path);
      expect(out.status, `outsider ${path}`).toBe(404);
      const view = await api(viewer.jar, "GET", path);
      expect(view.status, `viewer ${path}`).toBe(200);
    }

    // Input validation still applies to viewers (never bypassed by the role).
    expect((await api(viewer.jar, "GET", `/api/projects/${projectId}/activity?page=0`)).status).toBe(422);
    expect((await api(viewer.jar, "GET", `/api/projects/${projectId}/activity/summary?days=0`)).status).toBe(422);
    expect((await api(viewer.jar, "GET", `/api/projects/${projectId}/lineage?nodeType=BOGUS`)).status).toBe(422);
  }, 90000);

  it("blocks audit-decision writes for viewers and outsiders while editors can record a review", async () => {
    const reviewCases: Array<{ path: string; body: unknown }> = [
      { path: `/api/analyses/${analysisId}/reviews`, body: { decision: "accepted", rationale: "Audit review" } },
      { path: `/api/concepts/${conceptId}/reviews`, body: { decision: "approved", rationale: "Audit review" } },
      { path: `/api/elements/${elementId}/reviews`, body: { decision: "approved", rationale: "Audit review" } },
    ];

    for (const { path, body } of reviewCases) {
      const anon = await api(null, "POST", path, body);
      expect(anon.status, `anonymous POST ${path}`).toBe(401);
      const out = await api(outsider.jar, "POST", path, body);
      expect(out.status, `outsider POST ${path}`).toBe(404);
      const view = await api(viewer.jar, "POST", path, body);
      expect(view.status, `viewer POST ${path}`).toBe(403);
    }

    // The owner (editor+) can record the analysis review, and the timeline
    // reflects the authenticated actor (never a client-supplied id).
    const accepted = await api<{ data: { review: { reviewerId: string; decision: string } } }>(
      owner.jar,
      "POST",
      `/api/analyses/${analysisId}/reviews`,
      { decision: "accepted", rationale: "Audit review from owner" },
    );
    expect(accepted.status).toBe(201);
    expect(accepted.body.data.review.reviewerId).toBe(owner.id);

    const history = await api<{ data: Array<{ reviewerId: string }> }>(viewer.jar, "GET", `/api/analyses/${analysisId}/reviews`);
    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0]!.reviewerId).toBe(owner.id);

    // Activity history records real actions and never accepts forged rows from
    // clients (activity_logs writes are trigger-only).
    const activity = await api<{ data: Array<{ actorId: string | null }> }>(viewer.jar, "GET", `/api/projects/${projectId}/activity?pageSize=100`);
    expect(activity.status).toBe(200);
    expect(activity.body.data.every((a) => a.actorId === null || a.actorId === owner.id || a.actorId === viewer.id)).toBe(true);
  }, 90000);

  it("returns consistent pagination metadata for audit history when a page is out of range", async () => {
    const meta = await api<{ data: unknown[]; meta: { page: number; pageSize: number; total: number; totalPages: number } }>(
      viewer.jar,
      "GET",
      `/api/projects/${projectId}/activity?page=99999&pageSize=10`,
    );
    expect(meta.status).toBe(200);
    expect(meta.body.data).toEqual([]);
    expect(meta.body.meta.page).toBe(99999);
    expect(meta.body.meta.pageSize).toBe(10);
    expect(meta.body.meta.total).toBeGreaterThan(0);
    expect(meta.body.meta.totalPages).toBe(Math.ceil(meta.body.meta.total / 10));

    const reviewBeyond = await api<{ data: unknown[]; meta: { total: number } }>(
      viewer.jar,
      "GET",
      `/api/analyses/${analysisId}/reviews?page=5&pageSize=10`,
    );
    expect(reviewBeyond.status).toBe(200);
    expect(reviewBeyond.body.data).toEqual([]);
    expect(reviewBeyond.body.meta.total).toBe(1);
  }, 60000);
});
