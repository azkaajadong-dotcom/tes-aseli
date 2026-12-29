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
import {
  startMockProvider,
  validConceptGenerationJson,
  validElementExtractionJson,
  type MockProvider,
} from "./mock-provider";

/**
 * End-to-end API tests for Phase R1 — explicit human approval workflow for
 * AI-suggested concepts and AI-extracted elements.
 *
 * Real route → service → SECURITY DEFINER review_content_approval RPC →
 * append-only content_approvals ledger → lineage node sync → activity log.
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

interface ApprovalBody {
  id: string;
  projectId: string;
  entityType: string;
  entityId: string;
  reviewerId: string | null;
  decision: string;
  rationale: string;
  createdAt: string;
}

interface ConceptBody {
  id: string;
  origin: string;
  approvedBy: string | null;
  approvedAt: string | null;
}

interface ElementBody {
  id: string;
  origin: string;
  approvedBy: string | null;
  approvedAt: string | null;
}

describeApi("Phase R1 API end-to-end — content approval workflow", () => {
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

  async function createProject(owner: TestUser, name = "Approval Project"): Promise<string> {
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
      rawIdea: "A backpack with solar panels for charging devices outdoors",
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function generateConcepts(owner: TestUser, ideaId: string, body: unknown = { count: 1 }) {
    return api<{ data: { concepts: ConceptBody[] } }>(
      owner.jar,
      "POST",
      `/api/ideas/${ideaId}/concepts/generate`,
      body,
      { "Idempotency-Key": crypto.randomUUID() },
    );
  }

  async function extractElement(owner: TestUser, referenceId: string) {
    return api<{ data: { elements: ElementBody[] } }>(
      owner.jar,
      "POST",
      `/api/references/${referenceId}/extractions`,
      {},
      { "Idempotency-Key": crypto.randomUUID() },
    );
  }

  async function review(user: TestUser, path: string, body: unknown) {
    return api<{ data: { approval: ApprovalBody; approvedBy: string | null; approvedAt: string | null } }>(
      user.jar,
      "POST",
      path,
      body,
    );
  }

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ content: validConceptGenerationJson() }));
    admin = await createAdminClient();
    client = await startApiServer(baseEnv());
  }, 60000);

  beforeEach(() => {
    mock.requests.length = 0;
    mock.setHandler(() => ({ content: validConceptGenerationJson() }));
  });

  afterAll(async () => {
    await client?.stop();
    await mock?.close();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("approves and rejects an AI-generated concept with an auditable trail, lineage sync and activity log", async () => {
    const owner = await registerUser("ca-basic-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    const generated = await generateConcepts(owner, ideaId);
    expect(generated.status).toBe(201);
    const concept = generated.body.data.concepts[0]!;
    expect(concept.origin).toBe("ai_suggestion");
    expect(concept.approvedBy).toBeNull();
    expect(concept.approvedAt).toBeNull();

    // Approval without rationale / invalid decision is rejected.
    expect((await review(owner, `/api/concepts/${concept.id}/reviews`, { decision: "approved", rationale: "  " })).status).toBe(422);
    expect((await review(owner, `/api/concepts/${concept.id}/reviews`, { decision: "maybe", rationale: "x" })).status).toBe(422);
    expect((await review(owner, `/api/concepts/${concept.id}/reviews`, { decision: "approved", rationale: "x", reviewerId: owner.id })).status).toBe(422);

    // Approve.
    const approved = await review(owner, `/api/concepts/${concept.id}/reviews`, {
      decision: "approved",
      rationale: "Strong direction, worth exploring",
    });
    expect(approved.status).toBe(201);
    expect(approved.body.data.approval).toMatchObject({
      projectId,
      entityType: "concept",
      entityId: concept.id,
      reviewerId: owner.id,
      decision: "approved",
      rationale: "Strong direction, worth exploring",
    });
    expect(approved.body.data.approvedBy).toBe(owner.id);
    expect(approved.body.data.approvedAt).toBeTruthy();

    const conceptAfter = await api<{ data: ConceptBody }>(owner.jar, "GET", `/api/concepts/${concept.id}`);
    expect(conceptAfter.body.data).toMatchObject({ approvedBy: owner.id, origin: "ai_suggestion" });
    expect(conceptAfter.body.data.approvedAt).toBeTruthy();

    // Lineage node mirrors approval.
    const node = await admin.query(
      "select approval_status, approved_by, approved_at from public.lineage_nodes where project_id = $1 and ref_table = 'concepts' and ref_id = $2",
      [projectId, concept.id],
    );
    expect(node.rows[0]).toMatchObject({ approval_status: "approved", approved_by: owner.id });
    expect(node.rows[0].approved_at).toBeTruthy();

    // Activity log records the approval with the reviewer as actor.
    const activity = await api<{ data: Array<{ action: string; actorId: string; entityId: string }> }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/activity?action=concept.approved`,
    );
    expect(activity.status).toBe(200);
    expect(activity.body.data).toHaveLength(1);
    expect(activity.body.data[0]).toMatchObject({ actorId: owner.id, entityId: concept.id });

    // Reject: clears approval fields and marks the lineage node rejected.
    const rejected = await review(owner, `/api/concepts/${concept.id}/reviews`, {
      decision: "rejected",
      rationale: "Not aligned with the current direction",
    });
    expect(rejected.status).toBe(201);
    expect(rejected.body.data.approvedBy).toBeNull();
    expect(rejected.body.data.approvedAt).toBeNull();
    const conceptRejected = await api<{ data: ConceptBody }>(owner.jar, "GET", `/api/concepts/${concept.id}`);
    expect(conceptRejected.body.data.approvedBy).toBeNull();
    expect(conceptRejected.body.data.approvedAt).toBeNull();
    const nodeRejected = await admin.query(
      "select approval_status, approved_by from public.lineage_nodes where project_id = $1 and ref_table = 'concepts' and ref_id = $2",
      [projectId, concept.id],
    );
    expect(nodeRejected.rows[0]).toMatchObject({ approval_status: "rejected", approved_by: owner.id });

    // History is append-only, newest first.
    const history = await api<{ data: ApprovalBody[]; meta: { total: number } }>(
      owner.jar,
      "GET",
      `/api/concepts/${concept.id}/reviews`,
    );
    expect(history.status).toBe(200);
    expect(history.body.meta.total).toBe(2);
    expect(history.body.data.map((r) => r.decision)).toEqual(["rejected", "approved"]);

    // Even the DB admin cannot rewrite or delete an audit row.
    await expect(
      admin.query("update public.content_approvals set rationale = 'tampered' where id = $1", [approved.body.data.approval.id]),
    ).rejects.toThrow(/append-only/);
    await expect(
      admin.query("delete from public.content_approvals where id = $1", [approved.body.data.approval.id]),
    ).rejects.toThrow(/append-only/);

    // A concept with approval history cannot be hard-deleted (archive instead).
    expect((await api(owner.jar, "DELETE", `/api/concepts/${concept.id}`)).status).toBe(409);
  });

  it("direct table updates cannot self-approve AI content; only the RPC can", async () => {
    const owner = await registerUser("ca-guard-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const generated = await generateConcepts(owner, ideaId);
    const concept = generated.body.data.concepts[0]!;

    // The admin connection bypasses RLS but the guard trigger still refuses an
    // approved_by change without a same-transaction approval row.
    await expect(
      admin.query("update public.concepts set approved_by = $1, approved_at = now() where id = $2", [owner.id, concept.id]),
    ).rejects.toThrow(/content approval must be recorded through the approval workflow/);
    await expect(
      admin.query("update public.concepts set approved_by = $1 where id = $2", [owner.id, concept.id]),
    ).rejects.toThrow(/content approval must be recorded through the approval workflow/);

    // Human-created concepts cannot be reviewed (422) and need no approval.
    const human = await api<{ data: ConceptBody }>(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
      title: "Human concept",
      description: "Written by a person",
    });
    expect(human.status).toBe(201);
    expect(human.body.data.origin).toBe("human");
    const reviewHuman = await review(owner, `/api/concepts/${human.body.data.id}/reviews`, {
      decision: "approved",
      rationale: "Already human",
    });
    expect(reviewHuman.status).toBe(422);

    // Inserting an approval row for a human concept is refused by the trigger.
    await expect(
      admin.query(
        "insert into public.content_approvals (project_id, entity_type, entity_id, reviewer_id, decision, rationale) values ($1, 'concept', $2, $3, 'approved', 'x')",
        [projectId, human.body.data.id, owner.id],
      ),
    ).rejects.toThrow(/only AI-suggested content requires human approval/);
  });

  it("enforces roles and cross-project isolation for concept approvals", async () => {
    const owner = await registerUser("ca-role-owner");
    const editor = await registerUser("ca-role-editor");
    const viewer = await registerUser("ca-role-viewer");
    const outsider = await registerUser("ca-role-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    await addMember(owner, projectId, viewer.id, "viewer");
    const ideaId = await createIdea(owner, projectId);
    const generated = await generateConcepts(owner, ideaId);
    const concept = generated.body.data.concepts[0]!;
    const reviewPath = `/api/concepts/${concept.id}/reviews`;

    expect((await review(viewer, reviewPath, { decision: "approved", rationale: "x" })).status).toBe(403);
    expect((await review(outsider, reviewPath, { decision: "approved", rationale: "x" })).status).toBe(404);
    expect((await api(outsider.jar, "GET", reviewPath)).status).toBe(404);
    expect((await api(null, "POST", reviewPath, { decision: "approved", rationale: "x" })).status).toBe(401);
    expect((await review(owner, `/api/concepts/${crypto.randomUUID()}/reviews`, { decision: "approved", rationale: "x" })).status).toBe(404);

    // Editor approves; viewer reads history.
    expect((await review(editor, reviewPath, { decision: "approved", rationale: "Good" })).status).toBe(201);
    expect((await api(viewer.jar, "GET", reviewPath)).status).toBe(200);

    // The RPC refuses non-editors even if called directly.
    const direct = await api<{ error?: { code: string } }>(
      viewer.jar,
      "POST",
      reviewPath,
      { decision: "rejected", rationale: "x" },
    );
    expect(direct.status).toBe(403);
  });

  it("approves AI-extracted elements and gates concept generation on that approval", async () => {
    const owner = await registerUser("ca-el-owner");
    const editor = await registerUser("ca-el-editor");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    const ideaId = await createIdea(owner, projectId);

    const reference = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Solar fabric study",
      sourceType: "academic",
      sourceUrl: "https://example.org/solar-fabric",
      summary:
        "The study describes a flexible thin-film solar cell laminated directly onto fabric for outdoor charging.",
    });
    expect(reference.status).toBe(201);

    mock.setHandler(() => ({ content: validElementExtractionJson() }));
    const extracted = await extractElement(owner, reference.body.data.id);
    expect(extracted.status).toBe(201);
    const element = extracted.body.data.elements[0]!;
    expect(element.origin).toBe("ai_suggestion");
    expect(element.approvedBy).toBeNull();

    // The element's lineage node starts pending.
    const pending = await admin.query(
      "select approval_status from public.lineage_nodes where project_id = $1 and ref_table = 'extracted_elements' and ref_id = $2",
      [projectId, element.id],
    );
    expect(pending.rows[0].approval_status).toBe("pending");

    // Unapproved AI-extracted elements are rejected as generation input.
    mock.setHandler(() => ({ content: validConceptGenerationJson() }));
    mock.requests.length = 0;
    const blocked = await generateConcepts(owner, ideaId, { elementIds: [element.id], count: 1 });
    expect(blocked.status).toBe(422);
    expect(mock.requests).toHaveLength(0);

    // Approve the element (editor), then generation accepts it as input.
    const approved = await review(editor, `/api/elements/${element.id}/reviews`, {
      decision: "approved",
      rationale: "Relevant material principle",
    });
    expect(approved.status).toBe(201);
    expect(approved.body.data.approvedBy).toBe(editor.id);
    const elementAfter = await api<{ data: ElementBody }>(owner.jar, "GET", `/api/elements/${element.id}`);
    expect(elementAfter.body.data.approvedBy).toBe(editor.id);
    expect(elementAfter.body.data.approvedAt).toBeTruthy();
    const nodeApproved = await admin.query(
      "select approval_status, approved_by from public.lineage_nodes where project_id = $1 and ref_table = 'extracted_elements' and ref_id = $2",
      [projectId, element.id],
    );
    expect(nodeApproved.rows[0]).toMatchObject({ approval_status: "approved", approved_by: editor.id });

    mock.setHandler(() => ({ content: validConceptGenerationJson() }));
    mock.requests.length = 0;
    const allowed = await generateConcepts(owner, ideaId, { elementIds: [element.id], count: 1 });
    expect(allowed.status).toBe(201);
    expect(mock.requests).toHaveLength(1);
    const sent = mock.requests[0]!.messages.find((m) => m.role === "user")!.content;
    expect(sent).toContain("flexible thin-film solar cell laminated onto fabric");

    // Direct DB update without the workflow is refused for elements too.
    await expect(
      admin.query("update public.extracted_elements set approved_by = null, approved_at = null where id = $1", [element.id]),
    ).rejects.toThrow(/content approval must be recorded through the approval workflow/);

    // History listing works.
    const history = await api<{ data: ApprovalBody[]; meta: { total: number } }>(
      owner.jar,
      "GET",
      `/api/elements/${element.id}/reviews`,
    );
    expect(history.status).toBe(200);
    expect(history.body.data[0]).toMatchObject({ entityType: "extracted_element", decision: "approved" });

    // Deleting the element removes its approval rows (and the element is gone).
    expect((await api(owner.jar, "DELETE", `/api/elements/${element.id}`)).status).toBe(204);
    expect(
      (await admin.query("select count(*)::int as n from public.content_approvals where entity_id = $1", [element.id])).rows[0].n,
    ).toBe(0);
  });

  it("deleting the approver's account reverts the approval (no unattributed approval remains)", async () => {
    const owner = await registerUser("ca-cascade-owner");
    const approver = await registerUser("ca-cascade-approver");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, approver.id, "editor");
    const ideaId = await createIdea(owner, projectId);
    const generated = await generateConcepts(owner, ideaId);
    const concept = generated.body.data.concepts[0]!;

    const approved = await review(approver, `/api/concepts/${concept.id}/reviews`, {
      decision: "approved",
      rationale: "Looks good",
    });
    expect(approved.status).toBe(201);

    // Delete the approver account: approved_by is SET NULL by FK; the guard
    // trigger clears approved_at too so no partial approval remains.
    await cleanupUsers(admin, [approver.email]);
    const conceptAfter = await admin.query(
      "select approved_by, approved_at, origin from public.concepts where id = $1",
      [concept.id],
    );
    expect(conceptAfter.rows[0]).toMatchObject({ approved_by: null, approved_at: null, origin: "ai_suggestion" });

    // The audit trail still records the historical decision (reviewer nulled).
    const audit = await admin.query(
      "select reviewer_id, decision, rationale from public.content_approvals where entity_id = $1",
      [concept.id],
    );
    expect(audit.rows[0]).toMatchObject({ reviewer_id: null, decision: "approved", rationale: "Looks good" });
  });

  it("a rejected-then-reapproved element is accepted for generation, and approval is idempotent to re-approve", async () => {
    const owner = await registerUser("ca-toggle-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const generated = await generateConcepts(owner, ideaId);
    const concept = generated.body.data.concepts[0]!;

    expect(
      (await review(owner, `/api/concepts/${concept.id}/reviews`, { decision: "rejected", rationale: "No" })).status,
    ).toBe(201);
    const rejectedLookup = await api<{ data: ConceptBody }>(owner.jar, "GET", `/api/concepts/${concept.id}`);
    expect(rejectedLookup.body.data.approvedBy).toBeNull();

    expect(
      (await review(owner, `/api/concepts/${concept.id}/reviews`, { decision: "approved", rationale: "Actually yes" })).status,
    ).toBe(201);
    const after = await api<{ data: ConceptBody }>(owner.jar, "GET", `/api/concepts/${concept.id}`);
    expect(after.body.data.approvedBy).toBe(owner.id);
    const node = await admin.query(
      "select approval_status from public.lineage_nodes where project_id = $1 and ref_table = 'concepts' and ref_id = $2",
      [projectId, concept.id],
    );
    expect(node.rows[0].approval_status).toBe("approved");
  });
});
