import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client, type QueryResultRow } from "pg";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  localSupabaseEnv,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  TEST_DATABASE_URL,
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
 * End-to-end regression tests for the approval/provenance integrity rules
 * (migration 0034) and the lineage-relation edges (migration 0035).
 *
 * Direct database access uses the `authenticated` role with a JWT sub so the
 * privilege revokes and trigger guards are exercised as a real client would.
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

describeApi("Approval & provenance integrity (migrations 0034–0035)", () => {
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

  /** Run SQL as the `authenticated` role for a user (single transaction). */
  async function asAuthenticated<T extends QueryResultRow = Record<string, unknown>>(
    userId: string,
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const c = new Client({ connectionString: TEST_DATABASE_URL });
    await c.connect();
    try {
      await c.query("begin");
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      const result = await c.query<T>(sql, params);
      await c.query("commit");
      return result.rows;
    } catch (error) {
      await c.query("rollback").catch(() => {});
      throw error;
    } finally {
      await c.end();
    }
  }

  async function registerUser(label: string): Promise<TestUser> {
    return registerTestUser(client, label, createdEmails);
  }

  async function createProject(owner: TestUser, name = "Integrity Project"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function createIdea(owner: TestUser, projectId: string): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels for charging devices outdoors",
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function createReference(owner: TestUser, projectId: string): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Solar fabric study",
      sourceType: "academic",
      sourceUrl: "https://example.org/solar-fabric",
      summary:
        "The study describes a flexible thin-film solar cell laminated directly onto fabric for outdoor charging.",
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function generateConcepts(owner: TestUser, ideaId: string, body: unknown = { count: 1 }) {
    return api<{ data: { concepts: Array<{ id: string; approvedBy: string | null }>; runId: string } }>(
      owner.jar,
      "POST",
      `/api/ideas/${ideaId}/concepts/generate`,
      body,
      { "Idempotency-Key": crypto.randomUUID() },
    );
  }

  async function review(owner: TestUser, path: string, decision: string, rationale = "Good") {
    return api<{ data: { approval: { id: string; decision: string }; approvedBy: string | null } }>(
      owner.jar,
      "POST",
      path,
      { decision, rationale },
    );
  }

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ content: validConceptGenerationJson() }));
    admin = await createAdminClient();
    client = await startApiServer(baseEnv());
  }, 60000);

  afterAll(async () => {
    await client?.stop();
    await mock?.close();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("blocks self-approval on INSERT, direct ledger writes, direct lineage writes and direct approval clearing", async () => {
    const owner = await registerUser("ai-integrity-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const referenceId = await createReference(owner, projectId);

    // INSERT guard: content must start unapproved (even privileged admin).
    await expect(
      admin.query(
        "insert into public.concepts (project_id, idea_id, created_by, title, description, origin, approved_by, approved_at) values ($1,$2,$3,'x','d','ai_suggestion',$3, now())",
        [projectId, ideaId, owner.id],
      ),
    ).rejects.toThrow(/content must start unapproved/);
    await expect(
      admin.query(
        "insert into public.extracted_elements (reference_id, project_id, label, content, created_by, origin, approved_by, approved_at) values ($1,$2,'L','C',$3,'ai_suggestion',$3, now())",
        [referenceId, projectId, owner.id],
      ),
    ).rejects.toThrow(/content must start unapproved/);
    // Human-origin rows also cannot carry an approver at insert.
    await expect(
      admin.query(
        "insert into public.concepts (project_id, idea_id, created_by, title, description, origin, approved_by, approved_at) values ($1,$2,$3,'h','d','human',$3, now())",
        [projectId, ideaId, owner.id],
      ),
    ).rejects.toThrow(/content must start unapproved/);

    // Approval ledgers and lineage are read-only for authenticated clients.
    await expect(
      asAuthenticated(owner.id, "insert into public.content_approvals (project_id, entity_type, entity_id, reviewer_id, decision, rationale) values ($1,'concept',$2,$3,'approved','forged')", [projectId, ideaId, owner.id]),
    ).rejects.toThrow(/permission denied for table content_approvals/);
    await expect(
      asAuthenticated(owner.id, "insert into public.lineage_nodes (project_id, node_type, label) values ($1,'CONCEPT','x')", [projectId]),
    ).rejects.toThrow(/permission denied for table lineage_nodes/);
    await expect(
      asAuthenticated(owner.id, "update public.lineage_nodes set approval_status = 'approved' where project_id = $1", [projectId]),
    ).rejects.toThrow(/permission denied for table lineage_nodes/);
    await expect(
      asAuthenticated(owner.id, "delete from public.lineage_edges where project_id = $1", [projectId]),
    ).rejects.toThrow(/permission denied for table lineage_edges/);

    // Generate + approve a concept through the workflow.
    const generated = await generateConcepts(owner, ideaId);
    expect(generated.status).toBe(201);
    const conceptId = generated.body.data.concepts[0]!.id;
    const approved = await review(owner, `/api/concepts/${conceptId}/reviews`, "approved");
    expect(approved.status).toBe(201);

    // Directly clearing approved_by is refused (only the workflow or the
    // approver-account FK cascade may clear it).
    await expect(
      asAuthenticated(owner.id, "update public.concepts set approved_by = null where id = $1", [conceptId]),
    ).rejects.toThrow(/content approval must be recorded through the approval workflow/);

    // The approval decision mirrors onto the approved concept node's
    // ai_suggestion edge (the unapproved sibling concept stays pending).
    const node = await admin.query(
      "select id from public.lineage_nodes where project_id = $1 and ref_table = 'concepts' and ref_id = $2",
      [projectId, conceptId],
    );
    const nodeId = node.rows[0]!.id as string;
    const edges = await admin.query(
      "select approval_status from public.lineage_edges where project_id = $1 and origin = 'ai_suggestion' and source_node_id = $2",
      [projectId, nodeId],
    );
    expect(edges.rows.length).toBeGreaterThan(0);
    expect(edges.rows.every((e) => e.approval_status === "approved")).toBe(true);
  });

  it("editing approved AI content invalidates the approval (ledger + lineage) and blocks provenance rewrites", async () => {
    const owner = await registerUser("ai-edit-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    const generated = await generateConcepts(owner, ideaId);
    expect(generated.status).toBe(201);
    const conceptId = generated.body.data.concepts[0]!.id;
    expect((await review(owner, `/api/concepts/${conceptId}/reviews`, "approved")).status).toBe(201);

    // Editing the approved content clears the approval and records an
    // `invalidated` entry; the lineage node and edges return to pending.
    const patched = await api<{ data: { approvedBy: string | null; approvedAt: string | null; description: string } }>(
      owner.jar,
      "PATCH",
      `/api/concepts/${conceptId}`,
      { description: "Edited after approval" },
    );
    expect(patched.status).toBe(200);
    expect(patched.body.data.description).toBe("Edited after approval");
    expect(patched.body.data.approvedBy).toBeNull();
    expect(patched.body.data.approvedAt).toBeNull();

    const history = await api<{ data: Array<{ decision: string }> }>(
      owner.jar,
      "GET",
      `/api/concepts/${conceptId}/reviews?order=asc`,
    );
    expect(history.status).toBe(200);
    expect(history.body.data.map((h) => h.decision)).toEqual(["approved", "invalidated"]);

    const node = await admin.query(
      "select id, approval_status, approved_by from public.lineage_nodes where project_id = $1 and ref_table = 'concepts' and ref_id = $2",
      [projectId, conceptId],
    );
    expect(node.rows[0]).toMatchObject({ approval_status: "pending", approved_by: null });
    const edges = await admin.query(
      "select approval_status from public.lineage_edges where project_id = $1 and origin = 'ai_suggestion' and source_node_id = $2",
      [projectId, node.rows[0]!.id],
    );
    expect(edges.rows.length).toBeGreaterThan(0);
    expect(edges.rows.every((e) => e.approval_status === "pending")).toBe(true);

    // Provenance fields are immutable for editors and privileged connections.
    await expect(
      asAuthenticated(owner.id, "update public.concepts set origin = 'human' where id = $1", [conceptId]),
    ).rejects.toThrow(/concept provenance cannot be changed/);
    await expect(
      asAuthenticated(owner.id, "update public.concepts set generation_model = 'forged' where id = $1", [conceptId]),
    ).rejects.toThrow(/concept provenance cannot be changed/);
    await expect(
      asAuthenticated(owner.id, "update public.concepts set created_by = null where id = $1", [conceptId]),
    ).rejects.toThrow(/content creator cannot be changed/);
  });

  it("enforces reference origin immutability and approver attribution; reverts lineage on approver-account deletion", async () => {
    const owner = await registerUser("ai-ref-owner");
    const approver = await registerUser("ai-ref-approver");
    const projectId = await createProject(owner);
    await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: approver.id, role: "editor" });
    const referenceId = await createReference(owner, projectId);
    const ideaId = await createIdea(owner, projectId);

    // Origin cannot be rewritten; approver must be the session user.
    await expect(
      asAuthenticated(owner.id, "update public.references set origin = 'ai_suggestion' where id = $1", [referenceId]),
    ).rejects.toThrow(/reference origin cannot be changed/);
    await expect(
      asAuthenticated(owner.id, "update public.references set status = 'approved', approved_by = $1, approved_at = now() where id = $2", [approver.id, referenceId]),
    ).rejects.toThrow(/reference approver must match the authenticated user/);

    // Approve a generated concept as the approver, then delete the approver:
    // the concept approval clears and the lineage node/edges revert to pending.
    const generated = await generateConcepts(owner, ideaId);
    expect(generated.status).toBe(201);
    const conceptId = generated.body.data.concepts[0]!.id;
    expect((await review(approver, `/api/concepts/${conceptId}/reviews`, "approved")).status).toBe(201);
    await cleanupUsers(admin, [approver.email]);

    const concept = await admin.query("select approved_by, approved_at from public.concepts where id = $1", [conceptId]);
    expect(concept.rows[0]).toMatchObject({ approved_by: null, approved_at: null });
    const node = await admin.query(
      "select id, approval_status, approved_by from public.lineage_nodes where project_id = $1 and ref_table = 'concepts' and ref_id = $2",
      [projectId, conceptId],
    );
    expect(node.rows[0]).toMatchObject({ approval_status: "pending", approved_by: null });
    const edges = await admin.query(
      "select approval_status from public.lineage_edges where project_id = $1 and origin = 'ai_suggestion' and source_node_id = $2",
      [projectId, node.rows[0]!.id],
    );
    expect(edges.rows.length).toBeGreaterThan(0);
    expect(edges.rows.every((e) => e.approval_status === "pending")).toBe(true);
  });

  it("blocks rejected/revised analyses as concept-generation input and uses accepted ones", async () => {
    const owner = await registerUser("ai-gen-input-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    // Problem identification run, then reject it.
    mock.setHandler(() => ({
      content: JSON.stringify({
        coreProblem: "Devices run out of battery outdoors",
        problemStatement: "Hikers need to charge devices outdoors",
        problemContext: "Outdoor trips",
        affectedGroups: [{ group: "Hikers", description: "Hiking" }],
        painPoints: [{ painPoint: "Battery", affectedGroup: "Hikers", description: "Devices die" }],
        rootCauseHypotheses: [{ hypothesis: "No power outdoors", rationale: "Outdoors", confidence: "medium" }],
        evidence: [{ claim: "Hikers are target users", source: null, supportStrength: "weak", notes: "Stated" }],
        assumptions: [{ assumption: "Hikers carry devices", rationale: "Implied" }],
        severity: { level: "medium", rationale: "Convenience" },
        problemGaps: ["Frequency unknown"],
        validationQuestions: ["How often do devices run out?"],
        confidence: { level: "medium", rationale: "Stated" },
        limitations: ["No research"],
        provenance: { providedByUser: ["Hikers"], aiInferences: [], unknowns: [], needsValidation: [] },
      }),
    }));
    const problem = await api<{ data: { analysis: { id: string } } }>(
      owner.jar,
      "POST",
      `/api/ideas/${ideaId}/problem-identification`,
      {},
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(problem.status).toBe(201);
    const problemId = problem.body.data.analysis.id;
    expect(
      (await api(owner.jar, "POST", `/api/analyses/${problemId}/reviews`, { decision: "rejected", rationale: "Off" })).status,
    ).toBe(201);

    // Rejected problem analysis is refused as generation input.
    mock.setHandler(() => ({ content: validConceptGenerationJson() }));
    expect((await generateConcepts(owner, ideaId, { problemAnalysisId: problemId, count: 1 })).status).toBe(422);

    // A fresh accepted problem analysis is accepted and included in the prompt.
    mock.setHandler(() => ({
      content: JSON.stringify({
        coreProblem: "Devices run out of battery outdoors",
        problemStatement: "Hikers need to charge devices outdoors",
        problemContext: "Outdoor trips",
        affectedGroups: [],
        painPoints: [],
        rootCauseHypotheses: [],
        evidence: [],
        assumptions: [],
        severity: { level: "medium", rationale: "Convenience" },
        problemGaps: [],
        validationQuestions: ["How often do devices run out?"],
        confidence: { level: "medium", rationale: "Stated" },
        limitations: [],
        provenance: { providedByUser: [], aiInferences: [], unknowns: [], needsValidation: [] },
      }),
    }));
    const problem2 = await api<{ data: { analysis: { id: string } } }>(
      owner.jar,
      "POST",
      `/api/ideas/${ideaId}/problem-identification`,
      {},
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(problem2.status).toBe(201);
    const problem2Id = problem2.body.data.analysis.id;
    expect(
      (await api(owner.jar, "POST", `/api/analyses/${problem2Id}/reviews`, { decision: "accepted", rationale: "Good" })).status,
    ).toBe(201);

    mock.setHandler(() => ({ content: validConceptGenerationJson() }));
    mock.requests.length = 0;
    const generated = await generateConcepts(owner, ideaId, { problemAnalysisId: problem2Id, count: 1 });
    expect(generated.status).toBe(201);
    const userMessage = mock.requests[0]!.messages.find((m) => m.role === "user")!.content;
    expect(userMessage).toContain("problemIdentification");
    expect(userMessage).toContain("Devices run out of battery outdoors");

    // Rejected DNA analysis is also refused.
    mock.setHandler(() => ({
      content: JSON.stringify({
        corePurpose: "Charge devices",
        fundamentalMechanism: "Solar panels",
        keyAttributes: [], functionalCharacteristics: [], experientialCharacteristics: [],
        underlyingPrinciples: [], differentiatingElements: [], constraints: [], dependencies: [],
        creativeOpportunities: [], transformationDirections: [],
        provenance: { providedByUser: [], aiInferences: [], unknowns: [], needsValidation: [] },
      }),
    }));
    const dna = await api<{ data: { analysis: { id: string } } }>(
      owner.jar,
      "POST",
      `/api/ideas/${ideaId}/dna`,
      {},
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(dna.status).toBe(201);
    const dnaId = dna.body.data.analysis.id;
    expect(
      (await api(owner.jar, "POST", `/api/analyses/${dnaId}/reviews`, { decision: "revision_requested", rationale: "More" })).status,
    ).toBe(201);
    mock.setHandler(() => ({ content: validConceptGenerationJson() }));
    expect((await generateConcepts(owner, ideaId, { dnaAnalysisId: dnaId, count: 1 })).status).toBe(422);
  });

  it("records succession, branch and selection lineage edges and filters usable project elements", async () => {
    const owner = await registerUser("ai-rel-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    // Version succession: edit content -> v2 node gets DERIVED_FROM to v1.
    await api(owner.jar, "PATCH", `/api/ideas/${ideaId}`, { rawIdea: "Updated idea text" });
    const versions = await admin.query(
      "select iv.id, iv.version_number from public.idea_versions iv where iv.idea_id = $1 order by version_number",
      [ideaId],
    );
    expect(versions.rows).toHaveLength(2);
    const v1Node = await admin.query(
      "select id from public.lineage_nodes where project_id = $1 and node_type = 'RAW_IDEA' and ref_id = $2",
      [projectId, versions.rows[0].id],
    );
    const v2Node = await admin.query(
      "select id from public.lineage_nodes where project_id = $1 and node_type = 'RAW_IDEA' and ref_id = $2",
      [projectId, versions.rows[1].id],
    );
    const succession = await admin.query(
      "select edge_type, origin from public.lineage_edges where project_id = $1 and source_node_id = $2 and target_node_id = $3",
      [projectId, v2Node.rows[0].id, v1Node.rows[0].id],
    );
    expect(succession.rows[0]).toMatchObject({ edge_type: "DERIVED_FROM", origin: "human" });

    // Branch between two human concepts -> INSPIRED_BY edge child -> parent.
    const concept = async (title: string) => {
      const r = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
        title,
        description: "A description",
      });
      expect(r.status).toBe(201);
      return r.body.data.id;
    };
    const a = await concept("Concept A");
    const b = await concept("Concept B");
    const branch = await api<{ data: { branch: { id: string } } }>(
      owner.jar,
      "POST",
      `/api/concepts/${a}/branches`,
      { targetConceptId: b, branchReason: "Alternative" },
    );
    expect(branch.status).toBe(201);
    const inspired = await admin.query(
      "select e.edge_type, e.origin from public.lineage_edges e join public.lineage_nodes n on n.id = e.source_node_id where e.project_id = $1 and e.edge_type = 'INSPIRED_BY' and n.ref_id = $2",
      [projectId, b],
    );
    expect(inspired.rows[0]).toMatchObject({ edge_type: "INSPIRED_BY", origin: "human" });

    // Selection -> SELECTED_AS edge from the concept node to the version node.
    expect((await api(owner.jar, "POST", `/api/concepts/${a}/selection`, { reason: "Best" })).status).toBe(201);
    const selectedAs = await admin.query(
      "select edge_type, origin from public.lineage_edges where project_id = $1 and edge_type = 'SELECTED_AS'",
      [projectId],
    );
    expect(selectedAs.rows).toHaveLength(1);
    expect(selectedAs.rows[0]).toMatchObject({ edge_type: "SELECTED_AS", origin: "human" });

    // Deleting the branch removes its lineage edge only.
    const del = await api(owner.jar, "DELETE", `/api/concepts/${a}/branches/${branch.body.data.branch.id}`);
    expect(del.status).toBe(204);
    const afterDelete = await admin.query(
      "select count(*)::int as n from public.lineage_edges where project_id = $1 and edge_type = 'INSPIRED_BY'",
      [projectId],
    );
    expect(afterDelete.rows[0].n).toBe(0);

    // Project elements endpoint: usableOnly filters out unapproved AI elements.
    const referenceId = await createReference(owner, projectId);
    mock.setHandler(() => ({ content: validElementExtractionJson() }));
    const extracted = await api<{ data: { elements: Array<{ id: string }> } }>(
      owner.jar,
      "POST",
      `/api/references/${referenceId}/extractions`,
      {},
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(extracted.status).toBe(201);
    const aiElementId = extracted.body.data.elements[0]!.id;
    const humanElement = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/references/${referenceId}/elements`, {
      label: "Human element",
      content: "Human written element",
    });
    expect(humanElement.status).toBe(201);

    const usable = await api<{ data: Array<{ id: string }> }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/elements?usableOnly=true&pageSize=100`,
    );
    expect(usable.status).toBe(200);
    const usableIds = usable.body.data.map((e) => e.id);
    expect(usableIds).toContain(humanElement.body.data.id);
    expect(usableIds).not.toContain(aiElementId);

    expect((await review(owner, `/api/elements/${aiElementId}/reviews`, "approved")).status).toBe(201);
    const usableAfter = await api<{ data: Array<{ id: string }> }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/elements?usableOnly=true&pageSize=100`,
    );
    expect(usableAfter.body.data.map((e) => e.id)).toContain(aiElementId);

    const all = await api<{ data: Array<{ id: string }> }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/elements?pageSize=100`,
    );
    expect(all.body.data.map((e) => e.id)).toEqual(expect.arrayContaining([humanElement.body.data.id, aiElementId]));
  });
});
