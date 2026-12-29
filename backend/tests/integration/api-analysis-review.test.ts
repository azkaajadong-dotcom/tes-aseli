import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  localSupabaseEnv,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
  type CookieJar,
  type TestUser,
} from "./api-harness";
import { startMockProvider, validIdeaDnaJson, type MockProvider } from "./mock-provider";

/**
 * End-to-end API tests for Phase 4B.4 — AI review workflow.
 *
 * Creates real immutable AI analysis runs (via the mock provider) and then
 * reviews them through /api/analyses/[id]/reviews with real cookies, RLS and
 * the SECURITY DEFINER review RPC.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

const PRICING = JSON.stringify({
  version: "test-v1",
  effectiveDate: "2026-01-01",
  currency: "USD",
  models: { "mock/balanced": { inputPerMillion: 0.5, outputPerMillion: 1 } },
});

interface ReviewBody {
  id: string;
  projectId: string;
  ideaId: string;
  analysisId: string;
  analysisType: string;
  reviewerId: string | null;
  decision: string;
  rationale: string;
  createdAt: string;
}

describeApi("Phase 4B.4 API end-to-end — AI review workflow", () => {
  let mock: MockProvider;
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];
  const supabaseEnv = localSupabaseEnv();
  const serviceRoleKey = supabaseEnv?.SERVICE_ROLE_KEY ?? "";

  function baseEnv(overrides: Record<string, string> = {}): Record<string, string> {
    return {
      NEXROUTER_API_KEY: "test-key-not-real",
      NEXROUTER_BASE_URL: mock.baseUrl,
      NEXROUTER_MODEL_BALANCED: "mock/balanced",
      NEXROUTER_MAX_RETRIES: "0",
      NEXROUTER_PRICING: PRICING,
      NEXROUTER_MODEL_CAPABILITIES: JSON.stringify({ "mock/balanced": { structuredOutputs: true } }),
      SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
      ...overrides,
    };
  }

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

  async function createProject(owner: TestUser, name = "Review Project"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function addMember(owner: TestUser, projectId: string, userId: string, role: string) {
    const result = await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId, role });
    expect(result.status).toBe(201);
  }

  async function createIdea(owner: TestUser, projectId: string) {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels for charging devices outdoors",
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  /** Create an idea DNA analysis run to review. */
  async function createAnalysis(owner: TestUser, ideaId: string): Promise<string> {
    const result = await api<{ data: { analysis: { id: string } } }>(
      owner.jar,
      "POST",
      `/api/ideas/${ideaId}/dna`,
      {},
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(result.status).toBe(201);
    return result.body.data.analysis.id;
  }

  async function review(
    user: TestUser,
    analysisId: string,
    body: unknown,
    method: "POST" | "GET" = "POST",
  ) {
    return api<{ data: { review: ReviewBody; reviewStatus: string; reviewedBy: string; reviewedAt: string } }>(
      user.jar,
      method === "GET" ? "GET" : "POST",
      `/api/analyses/${analysisId}/reviews`,
      method === "GET" ? undefined : body,
    );
  }

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ content: validIdeaDnaJson() }));
    admin = await createAdminClient();
    client = await startApiServer(baseEnv());
  }, 60000);

  beforeEach(() => {
    mock.requests.length = 0;
    mock.setHandler(() => ({ content: validIdeaDnaJson() }));
  });

  afterAll(async () => {
    await client?.stop();
    await mock?.close();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("accepting an analysis records the review, preserves the AI output, and approves the lineage node", async () => {
    const owner = await registerUser("rv-accept-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const analysisId = await createAnalysis(owner, ideaId);

    const outputBefore = await admin.query("select output from public.idea_analyses where id = $1", [analysisId]);

    const result = await review(owner, analysisId, { decision: "accepted", rationale: "Matches the idea well" });
    expect(result.status).toBe(201);
    expect(result.body.data.review).toMatchObject({
      analysisId,
      analysisType: "idea_dna",
      reviewerId: owner.id,
      decision: "accepted",
      rationale: "Matches the idea well",
    });
    expect(result.body.data.reviewStatus).toBe("accepted");
    expect(result.body.data.reviewedBy).toBe(owner.id);

    // Analysis output is unchanged; review metadata is updated on the row.
    const row = await admin.query(
      "select output, review_status, reviewed_by, reviewed_at from public.idea_analyses where id = $1",
      [analysisId],
    );
    expect(row.rows[0].output).toEqual(outputBefore.rows[0].output);
    expect(row.rows[0]).toMatchObject({ review_status: "accepted", reviewed_by: owner.id });
    expect(row.rows[0].reviewed_at).toBeTruthy();

    // Lineage node is mirrored to approved with an approver.
    const node = await admin.query(
      "select approval_status, approved_by, approved_at from public.lineage_nodes where ref_table = 'idea_analyses' and ref_id = $1",
      [analysisId],
    );
    expect(node.rows[0].approval_status).toBe("approved");
    expect(node.rows[0].approved_by).toBe(owner.id);
    expect(node.rows[0].approved_at).toBeTruthy();
  });

  it("rejecting and requesting revision record append-only decisions and sync lineage status", async () => {
    const owner = await registerUser("rv-decisions-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const analysisId = await createAnalysis(owner, ideaId);

    const rejected = await review(owner, analysisId, { decision: "rejected", rationale: "Missed the point" });
    expect(rejected.status).toBe(201);
    expect(rejected.body.data.reviewStatus).toBe("rejected");

    const revision = await review(owner, analysisId, {
      decision: "revision_requested",
      rationale: "Add more attributes",
    });
    expect(revision.status).toBe(201);
    expect(revision.body.data.reviewStatus).toBe("revised");

    const accepted = await review(owner, analysisId, { decision: "accepted", rationale: "Now good" });
    expect(accepted.status).toBe(201);
    expect(accepted.body.data.reviewStatus).toBe("accepted");

    // All three decisions are preserved in order (append-only audit trail).
    const list = await review(owner, analysisId, undefined, "GET");
    expect(list.status).toBe(200);
    const reviews = (list.body as unknown as { data: ReviewBody[] }).data;
    expect(reviews.map((r) => r.decision)).toEqual(["accepted", "revision_requested", "rejected"]);

    // Final lineage state reflects the latest decision (approved).
    const node = await admin.query(
      "select approval_status from public.lineage_nodes where ref_table = 'idea_analyses' and ref_id = $1",
      [analysisId],
    );
    expect(node.rows[0].approval_status).toBe("approved");
  });

  it("enforces roles: viewer and outsider cannot review; viewer can read the review history", async () => {
    const owner = await registerUser("rv-role-owner");
    const editor = await registerUser("rv-role-editor");
    const viewer = await registerUser("rv-role-viewer");
    const outsider = await registerUser("rv-role-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    await addMember(owner, projectId, viewer.id, "viewer");
    const ideaId = await createIdea(owner, projectId);
    const analysisId = await createAnalysis(owner, ideaId);

    // Viewer cannot decide.
    expect((await review(viewer, analysisId, { decision: "accepted", rationale: "x" })).status).toBe(403);
    // Outsider gets 404 (no existence leak).
    expect((await review(outsider, analysisId, { decision: "accepted", rationale: "x" })).status).toBe(404);
    expect((await review(outsider, analysisId, undefined, "GET")).status).toBe(404);

    // Editor can decide; viewer can read.
    expect((await review(editor, analysisId, { decision: "accepted", rationale: "good" })).status).toBe(201);
    expect((await review(viewer, analysisId, undefined, "GET")).status).toBe(200);
  });

  it("validates the review payload and returns 404 for an unknown analysis", async () => {
    const owner = await registerUser("rv-validate-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const analysisId = await createAnalysis(owner, ideaId);

    expect((await review(owner, analysisId, { decision: "approved", rationale: "x" })).status).toBe(422);
    expect((await review(owner, analysisId, { decision: "accepted", rationale: "" })).status).toBe(422);
    expect(
      (await review(owner, analysisId, { decision: "accepted", rationale: "x", reviewedBy: "someone" })).status,
    ).toBe(422);
    expect((await review(owner, crypto.randomUUID(), { decision: "accepted", rationale: "x" })).status).toBe(404);
    expect((await api(null, "POST", `/api/analyses/${analysisId}/reviews`, { decision: "accepted", rationale: "x" })).status).toBe(401);
  });

  it("keeps the review audit trail append-only and analysis rows immutable for authenticated users", async () => {
    const owner = await registerUser("rv-immutable-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const analysisId = await createAnalysis(owner, ideaId);
    const created = await review(owner, analysisId, { decision: "accepted", rationale: "ok" });
    const reviewId = created.body.data.review.id;

    // Even the DB admin cannot rewrite/delete an audit row (trigger blocks it;
    // the FK-cascade allowance only applies to project cascade or user deletion).
    await expect(
      admin.query("update public.idea_analysis_reviews set rationale = 'tampered' where id = $1", [reviewId]),
    ).rejects.toThrow(/append-only/);
    await expect(
      admin.query("delete from public.idea_analysis_reviews where id = $1", [reviewId]),
    ).rejects.toThrow(/append-only/);

    // The output cannot be tampered with by an authenticated user either.
    await expect(
      admin.query("update public.idea_analyses set output = '{}'::jsonb where id = $1", [analysisId]),
    ).rejects.toThrow(/immutable/);
  });

  it("a revision request does not mutate the original analysis; re-running creates a new immutable run", async () => {
    const owner = await registerUser("rv-revision-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const firstId = await createAnalysis(owner, ideaId);

    const rev = await review(owner, firstId, { decision: "revision_requested", rationale: "Try again" });
    expect(rev.status).toBe(201);
    const original = await admin.query(
      "select id, output, review_status, reviewed_by from public.idea_analyses where id = $1",
      [firstId],
    );
    expect(original.rows[0].review_status).toBe("revised");

    // A new analysis run is a separate row; the original run is preserved.
    mock.setHandler(() => ({ content: validIdeaDnaJson({ corePurpose: "Revised purpose" }) }));
    const secondId = await createAnalysis(owner, ideaId);
    expect(secondId).not.toBe(firstId);
    const rows = await admin.query("select id, review_status from public.idea_analyses where idea_id = $1 order by created_at", [ideaId]);
    expect(rows.rows.map((r) => r.id)).toEqual([firstId, secondId]);
    expect(rows.rows[0].review_status).toBe("revised");
    expect(rows.rows[1].review_status).toBe("unreviewed");
  });
});
