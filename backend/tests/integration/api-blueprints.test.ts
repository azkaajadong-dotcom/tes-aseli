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
  validBlueprintNarrativeJson,
  validIdeaDnaJson,
  type MockProvider,
} from "./mock-provider";

/**
 * End-to-end API tests for Phase 7 — innovation blueprint.
 * Real routes → services → deterministic snapshot from real project records →
 * immutable versioned blueprint rows → OUTCOME lineage nodes; the optional AI
 * narrative step uses the mock provider only.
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

interface BlueprintBody {
  id: string;
  projectId: string;
  ideaId: string | null;
  conceptId: string | null;
  sourceBlueprintId: string | null;
  title: string;
  version: number;
  generationType: string;
  generationModel: string | null;
  generationPromptVersion: string | null;
  requestGroupId: string | null;
  corrected: boolean;
  snapshotHash: string | null;
  createdBy: string | null;
  content: {
    snapshot: {
      originalIdea: { id: string; ideaVersionId: string | null } | null;
      selectedConcept: { id: string; title: string } | null;
      missing: string[];
      sourceRefs: Array<{ table: string; id: string }>;
      evaluationResults: unknown[];
      creativeLineageSummary: { nodeCount: number; edgeCount: number };
      problemDefinition: { analysisId: string } | null;
    };
    narrative: { output: { executiveSummary: string }; modelId: string; promptId: string } | null;
  };
}

describeApi("Phase 7 API end-to-end — innovation blueprint", () => {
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

  async function createProject(owner: TestUser, name = "Blueprint Project"): Promise<string> {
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

  async function generate(
    user: TestUser,
    projectId: string,
    options: { key?: string | null; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.key) headers["Idempotency-Key"] = options.key;
    return api<{ data: { blueprint: BlueprintBody; replay: boolean } }>(
      user.jar,
      "POST",
      `/api/projects/${projectId}/blueprints`,
      options.body ?? {},
      headers,
    );
  }

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ content: validBlueprintNarrativeJson() }));
    admin = await createAdminClient();
    client = await startApiServer(baseEnv());
  }, 60000);

  beforeEach(() => {
    mock.requests.length = 0;
    mock.setHandler(() => ({ content: validBlueprintNarrativeJson() }));
  });

  afterAll(async () => {
    await client?.stop();
    await mock?.close();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("builds a deterministic snapshot-only blueprint from actual records, marks missing sections, and versions every run", async () => {
    const owner = await registerUser("bp-basic-owner");
    const projectId = await createProject(owner);

    // Empty project: missing sections are explicit and no provider is called.
    const first = await generate(owner, projectId, { body: {} });
    expect(first.status).toBe(201);
    expect(first.body.data.replay).toBe(false);
    const v1 = first.body.data.blueprint;
    expect(v1).toMatchObject({
      projectId,
      version: 1,
      generationType: "manual",
      generationModel: null,
      generationPromptVersion: null,
      sourceBlueprintId: null,
      createdBy: owner.id,
    });
    expect(v1.content.narrative).toBeNull();
    expect(v1.content.snapshot.originalIdea).toBeNull();
    expect(v1.content.snapshot.missing).toEqual(
      expect.arrayContaining(["original_idea", "problem_definition", "selected_concept", "evaluation_results"]),
    );
    expect(mock.requests).toHaveLength(0);

    // Now add real records: an idea, an accepted problem identification, a
    // concept and a human evaluation. The next blueprint is version 2 and
    // includes them.
    const ideaId = await createIdea(owner, projectId);
    mock.setHandler(() => ({
      content: JSON.stringify({
        coreProblem: "Devices run out of battery outdoors",
        problemStatement: "Hikers need charging outdoors",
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
    await api(owner.jar, "POST", `/api/analyses/${problem.body.data.analysis.id}/reviews`, {
      decision: "accepted",
      rationale: "Accurate",
    });
    mock.setHandler(() => ({ content: validIdeaDnaJson() }));

    const concept = await api<{ data: { id: string } }>(
      owner.jar,
      "POST",
      `/api/ideas/${ideaId}/concepts`,
      { title: "Foldable solar backpack", description: "Foldable panels on the flap." },
    );
    expect(concept.status).toBe(201);
    const evaluation = await api<{ data: { id: string } }>(
      owner.jar,
      "POST",
      `/api/projects/${projectId}/evaluations`,
      {
        title: "Field test",
        content: "Lasted two hours",
        evaluationType: "testing",
        dataClassification: "user_provided",
        score: 70,
        conceptId: concept.body.data.id,
      },
    );
    expect(evaluation.status).toBe(201);

    mock.requests.length = 0;
    const second = await generate(owner, projectId, { body: { ideaId, conceptId: concept.body.data.id } });
    expect(second.status).toBe(201);
    const v2 = second.body.data.blueprint;
    expect(v2.version).toBe(2);
    expect(v2.ideaId).toBe(ideaId);
    expect(v2.content.snapshot.originalIdea).toMatchObject({ id: ideaId });
    expect(v2.content.snapshot.problemDefinition).toMatchObject({ analysisId: problem.body.data.analysis.id });
    expect(v2.content.snapshot.evaluationResults).toHaveLength(1);
    expect(v2.content.snapshot.sourceRefs).toEqual(
      expect.arrayContaining([
        { table: "ideas", id: ideaId },
        { table: "idea_analyses", id: problem.body.data.analysis.id },
        { table: "concepts", id: concept.body.data.id },
        { table: "evaluations", id: evaluation.body.data.id },
      ]),
    );
    expect(v2.content.snapshot.missing).not.toContain("problem_definition");
    expect(v2.content.snapshot.missing).not.toContain("evaluation_results");
    expect(v2.snapshotHash).toHaveLength(64);
    expect(mock.requests).toHaveLength(0);

    // Earlier version is preserved untouched.
    const fetchedV1 = await api<{ data: BlueprintBody }>(owner.jar, "GET", `/api/blueprints/${v1.id}`);
    expect(fetchedV1.status).toBe(200);
    expect(fetchedV1.body.data.version).toBe(1);
    expect(fetchedV1.body.data.content.snapshot.originalIdea).toBeNull();
    expect(fetchedV1.body.data.content.snapshot.problemDefinition).toBeNull();

    // Listing is version-ordered newest first and filterable.
    const list = await api<{ data: BlueprintBody[]; meta: { total: number } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/blueprints`,
    );
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(2);
    expect(list.body.data.map((b) => b.version)).toEqual([2, 1]);
    const filtered = await api<{ data: BlueprintBody[]; meta: { total: number } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/blueprints?ideaId=${ideaId}`,
    );
    expect(filtered.body.meta.total).toBe(1);

    // Lineage: blueprint v2 creates an OUTCOME node (human, approved) derived
    // from the concept node; version 1 (project-level, no idea/concept) has a
    // node with no source edge.
    const nodes = await admin.query(
      "select id, node_type, origin, approval_status, ref_table, ref_id, metadata from public.lineage_nodes where project_id = $1 and ref_table = 'blueprints' order by created_at",
      [projectId],
    );
    expect(nodes.rows).toHaveLength(2);
    const v2Node = nodes.rows.find((n) => n.ref_id === v2.id);
    expect(v2Node).toMatchObject({ node_type: "OUTCOME", origin: "human", approval_status: "approved" });
    expect(v2Node.metadata.version).toBe(2);
    const conceptNode = await admin.query(
      "select id from public.lineage_nodes where project_id = $1 and node_type = 'CONCEPT' and ref_id = $2",
      [projectId, concept.body.data.id],
    );
    const edge = await admin.query(
      "select edge_type, origin, approval_status from public.lineage_edges where project_id = $1 and source_node_id = $2 and target_node_id = $3",
      [projectId, v2Node.id, conceptNode.rows[0].id],
    );
    expect(edge.rows[0]).toMatchObject({ edge_type: "DERIVED_FROM", origin: "human", approval_status: "approved" });

    // Immutability: even the DB admin cannot rewrite a historical version.
    await expect(
      admin.query("update public.blueprints set content = '{}'::jsonb where id = $1", [v1.id]),
    ).rejects.toThrow(/immutable historical versions/);
    await expect(
      admin.query("delete from public.blueprints where id = $1", [v1.id]),
    ).rejects.toThrow(/cannot be deleted/);
  });

  it("generates an AI narrative grounded in the snapshot with required idempotency, usage ledger and replay", async () => {
    const owner = await registerUser("bp-ai-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    // Narrative without an Idempotency-Key is rejected before any paid work.
    expect((await generate(owner, projectId, { body: { includeNarrative: true } })).status).toBe(422);
    expect((await generate(owner, projectId, { key: "short", body: { includeNarrative: true } })).status).toBe(422);
    expect(mock.requests).toHaveLength(0);

    const key = crypto.randomUUID();
    const result = await generate(owner, projectId, { key, body: { includeNarrative: true, ideaId } });
    expect(result.status).toBe(201);
    expect(result.body.data.replay).toBe(false);
    const blueprint = result.body.data.blueprint;
    expect(blueprint).toMatchObject({
      version: 1,
      generationType: "ai",
      generationModel: "mock/balanced",
      generationPromptVersion: "1.0.0",
      corrected: false,
    });
    expect(blueprint.content.narrative).toMatchObject({
      modelId: "mock/balanced",
      promptId: "blueprints.generation",
    });
    expect(blueprint.content.narrative!.output.executiveSummary).toContain("solar backpack");
    expect(blueprint.content.snapshot.missing).toContain("evaluation_results");

    // The prompt sent the snapshot as untrusted data and asked to respect missing sections.
    const sent = mock.requests[0]!;
    const systemMessage = sent.messages.find((m) => m.role === "system")!.content;
    const userMessage = sent.messages.find((m) => m.role === "user")!.content;
    expect(systemMessage).toContain("missing");
    expect(userMessage).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userMessage).toContain("Solar backpack");
    expect(userMessage).toContain('"missing"');
    expect(JSON.stringify(sent.raw.response_format)).toContain("executiveSummary");

    // Usage ledger records the blueprint_generation task under the request group.
    const usage = await admin.query(
      "select feature_name, prompt_id, prompt_version, request_status from public.ai_usage_logs where user_id = $1 and request_group_id = $2 order by attempt_index",
      [owner.id, blueprint.requestGroupId],
    );
    expect(usage.rows[usage.rows.length - 1]).toMatchObject({
      feature_name: "blueprint_generation",
      prompt_id: "blueprints.generation",
      prompt_version: "1.0.0",
      request_status: "success",
    });

    // AI blueprint lineage node is an OUTCOME with ai_suggestion/pending.
    const node = await admin.query(
      "select node_type, origin, approval_status from public.lineage_nodes where project_id = $1 and ref_table = 'blueprints' and ref_id = $2",
      [projectId, blueprint.id],
    );
    expect(node.rows[0]).toMatchObject({ node_type: "OUTCOME", origin: "ai_suggestion", approval_status: "pending" });

    // Replay: same key returns the stored blueprint without another provider call.
    const replay = await generate(owner, projectId, { key, body: { includeNarrative: true, ideaId } });
    expect(replay.status).toBe(200);
    expect(replay.body.data.replay).toBe(true);
    expect(replay.body.data.blueprint.id).toBe(blueprint.id);
    expect(mock.requests).toHaveLength(1);

    // Same key with a different payload is a conflict.
    const conflict = await generate(owner, projectId, { key, body: { includeNarrative: true } });
    expect(conflict.status).toBe(409);
    expect(mock.requests).toHaveLength(1);

    // Deterministic snapshot-only call ignores the header (no provider call)
    // and creates a new version without reusing the narrative request group.
    const manual = await generate(owner, projectId, { body: { ideaId } });
    expect(manual.status).toBe(201);
    expect(manual.body.data.blueprint.version).toBe(2);
    expect(manual.body.data.blueprint.generationType).toBe("manual");
    expect(mock.requests).toHaveLength(1);
  });

  it("rejects invalid narrative output without persisting and leaves the idempotency key retryable", async () => {
    const owner = await registerUser("bp-fail-owner");
    const projectId = await createProject(owner);
    const key = crypto.randomUUID();

    mock.setHandler(() => ({ content: JSON.stringify({ executiveSummary: "only this" }) }));
    const invalid = await generate(owner, projectId, { key, body: { includeNarrative: true } });
    expect(invalid.status).toBe(502);
    expect((invalid.body as unknown as { error: { code: string } }).error.code).toBe("AI_INVALID_OUTPUT");
    expect(
      (await admin.query("select count(*)::int as n from public.blueprints where project_id = $1", [projectId])).rows[0].n,
    ).toBe(0);

    // Provider failure is mapped safely.
    mock.setHandler(() => ({ status: 500, body: { error: { message: "upstream secret detail" } } }));
    const failed = await generate(owner, projectId, { key, body: { includeNarrative: true } });
    expect(failed.status).toBe(502);
    expect(JSON.stringify(failed.body)).not.toContain("upstream secret detail");

    // A retry with the same key now succeeds as version 1.
    mock.setHandler(() => ({ content: validBlueprintNarrativeJson() }));
    const retried = await generate(owner, projectId, { key, body: { includeNarrative: true } });
    expect(retried.status).toBe(201);
    expect(retried.body.data.blueprint.version).toBe(1);
  });

  it("enforces roles, auth, validation, source blueprint links and cross-project isolation", async () => {
    const owner = await registerUser("bp-role-owner");
    const editor = await registerUser("bp-role-editor");
    const viewer = await registerUser("bp-role-viewer");
    const outsider = await registerUser("bp-role-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    await addMember(owner, projectId, viewer.id, "viewer");
    const ideaId = await createIdea(owner, projectId);

    const otherProject = await createProject(outsider, "Other Blueprint Project");
    const otherIdea = await createIdea(outsider, otherProject);
    const otherBp = await generate(outsider, otherProject, { body: {} });
    expect(otherBp.status).toBe(201);

    expect((await generate(viewer, projectId, { body: {} })).status).toBe(403);
    expect((await generate(outsider, projectId, { body: {} })).status).toBe(404);
    expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/blueprints`)).status).toBe(404);
    expect((await api(outsider.jar, "GET", `/api/blueprints/${otherBp.body.data.blueprint.id}`)).status).toBe(200);
    expect((await api(owner.jar, "GET", `/api/blueprints/${otherBp.body.data.blueprint.id}`)).status).toBe(404);
    expect((await api(null, "GET", `/api/projects/${projectId}/blueprints`)).status).toBe(401);
    expect((await api(null, "POST", `/api/projects/${projectId}/blueprints`, {})).status).toBe(401);
    expect((await api(owner.jar, "POST", "/api/projects/not-a-uuid/blueprints", {})).status).toBe(422);
    expect((await generate(owner, projectId, { body: { extra: 1 } })).status).toBe(422);
    expect((await generate(owner, projectId, { body: { title: "   " } })).status).toBe(422);
    expect((await generate(owner, projectId, { body: { ideaId: otherIdea } })).status).toBe(404);
    expect((await generate(owner, projectId, { body: { conceptId: crypto.randomUUID() } })).status).toBe(404);
    expect((await generate(owner, projectId, { body: { sourceBlueprintId: otherBp.body.data.blueprint.id } })).status).toBe(404);
    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/blueprints?pageSize=1000`)).status).toBe(422);
    expect((await api(owner.jar, "GET", `/api/blueprints/${crypto.randomUUID()}`)).status).toBe(404);

    // Editor generates; viewer reads; viewer cannot generate.
    const created = await generate(editor, projectId, { body: { ideaId, title: "Custom title" } });
    expect(created.status).toBe(201);
    expect(created.body.data.blueprint.title).toBe("Custom title");
    expect(created.body.data.blueprint.version).toBe(1);

    // Regeneration with sourceBlueprintId links versions.
    const regen = await generate(editor, projectId, {
      body: { sourceBlueprintId: created.body.data.blueprint.id, title: "Custom title" },
    });
    expect(regen.status).toBe(201);
    expect(regen.body.data.blueprint.version).toBe(2);
    expect(regen.body.data.blueprint.sourceBlueprintId).toBe(created.body.data.blueprint.id);

    expect((await api(viewer.jar, "GET", `/api/projects/${projectId}/blueprints`)).status).toBe(200);
    expect((await api(viewer.jar, "GET", `/api/blueprints/${created.body.data.blueprint.id}`)).status).toBe(200);
  });

  it("concurrent duplicate narrative requests trigger one provider call and one blueprint", async () => {
    const owner = await registerUser("bp-concurrent-owner");
    const projectId = await createProject(owner);
    const key = crypto.randomUUID();
    mock.setHandler(() => ({ content: validBlueprintNarrativeJson(), delayMs: 400 }));

    const [a, b] = await Promise.all([
      generate(owner, projectId, { key, body: { includeNarrative: true } }),
      generate(owner, projectId, { key, body: { includeNarrative: true } }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.every((s) => [200, 201, 409].includes(s))).toBe(true);
    expect(mock.requests).toHaveLength(1);
    expect(
      (await admin.query("select count(*)::int as n from public.blueprints where project_id = $1", [projectId])).rows[0].n,
    ).toBe(1);
  });
});
