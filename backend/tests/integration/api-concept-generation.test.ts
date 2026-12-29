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
import { startMockProvider, validConceptGenerationJson, type MockProvider } from "./mock-provider";
import { withCreatedByInsertFailure } from "./fault-injection";

/**
 * End-to-end API tests for Phase 4D — AI concept generation.
 * Real route → service → AI service → preflight/budget/usage → atomic
 * persist_concept_generation RPC → lineage trigger, with only the provider
 * mocked.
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

interface ConceptBody {
  id: string;
  projectId: string;
  ideaId: string | null;
  title: string;
  description: string;
  differences: string | null;
  benefits: string | null;
  limitations: string | null;
  nextSteps: string | null;
  status: string;
  origin: string;
  generationModel: string | null;
  generationPromptVersion: string | null;
  generationRunId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
}

describeApi("Phase 4D API end-to-end — AI concept generation", () => {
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

  async function createProject(owner: TestUser, name = "Generation Project"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function addMember(owner: TestUser, projectId: string, userId: string, role: string) {
    const result = await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId, role });
    expect(result.status).toBe(201);
  }

  async function createIdea(owner: TestUser, projectId: string, overrides: Record<string, unknown> = {}) {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels for charging devices outdoors",
      ...overrides,
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function generate(
    user: TestUser,
    ideaId: string,
    options: { key?: string | null; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.key !== null) headers["Idempotency-Key"] = options.key ?? crypto.randomUUID();
    return api<{ data: { runId: string; concepts: ConceptBody[]; corrected: boolean; replay: boolean } }>(
      user.jar,
      "POST",
      `/api/ideas/${ideaId}/concepts/generate`,
      options.body ?? {},
      headers,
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

  it("generates concepts as AI suggestions (never approved), persists an immutable run, and records lineage", async () => {
    const owner = await registerUser("cg-basic-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    const result = await generate(owner, ideaId);
    expect(result.status).toBe(201);
    expect(result.body.data.replay).toBe(false);
    expect(result.body.data.concepts).toHaveLength(2);
    const [first] = result.body.data.concepts;
    expect(first).toMatchObject({
      ideaId,
      projectId,
      origin: "ai_suggestion",
      status: "draft",
      generationModel: "mock/balanced",
      generationPromptVersion: "3.0.0",
      generationRunId: result.body.data.runId,
      approvedBy: null,
      approvedAt: null,
    });
    expect(first!.title).toBe("Foldable solar backpack");

    // The immutable run row exists and is linked from the concepts.
    const run = await admin.query(
      "select idea_version_id, prompt_id, prompt_version, model_id, request_group_id, validation_status from public.concept_generation_runs where id = $1",
      [result.body.data.runId],
    );
    expect(run.rows[0]).toMatchObject({
      prompt_id: "concepts.generation",
      prompt_version: "3.0.0",
      model_id: "mock/balanced",
      validation_status: "schema_validated",
    });

    // Usage ledger records the concept_generation task/prompt version.
    const usage = await admin.query(
      "select request_status, feature_name, prompt_id, prompt_version from public.ai_usage_logs where user_id = $1 and request_group_id = $2 order by attempt_index",
      [owner.id, run.rows[0].request_group_id],
    );
    expect(usage.rows[usage.rows.length - 1]).toMatchObject({
      request_status: "success",
      feature_name: "concept_generation",
      prompt_id: "concepts.generation",
      prompt_version: "3.0.0",
    });

    // Lineage: a CONCEPT node (ai_suggestion, pending) derived from the idea version.
    const nodes = await admin.query(
      "select id, node_type, origin, approval_status, ref_table, ref_id, label from public.lineage_nodes where project_id = $1",
      [projectId],
    );
    const conceptNodes = nodes.rows.filter((n) => n.node_type === "CONCEPT");
    expect(conceptNodes).toHaveLength(2);
    expect(conceptNodes[0]).toMatchObject({ origin: "ai_suggestion", approval_status: "pending", ref_table: "concepts" });
    expect(conceptNodes[0].label).toContain("AI concept:");
    const versionNode = nodes.rows.find((n) => n.node_type === "RAW_IDEA");
    expect(versionNode).toBeTruthy();
    const edges = await admin.query(
      "select edge_type, source_node_id, target_node_id from public.lineage_edges where project_id = $1 and edge_type = 'DERIVED_FROM'",
      [projectId],
    );
    expect(edges.rows.some((e) => e.source_node_id === conceptNodes[0].id && e.target_node_id === versionNode.id)).toBe(true);
  });

  it("uses an optional DNA analysis and extracted elements as untrusted input and rejects cross-project ones", async () => {
    const owner = await registerUser("cg-input-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    // Create a DNA analysis to pass as input.
    mock.setHandler(() => ({
      content: JSON.stringify({
        corePurpose: "Charge devices outdoors",
        fundamentalMechanism: "Solar panels on a backpack",
        keyAttributes: [], functionalCharacteristics: [], experientialCharacteristics: [],
        underlyingPrinciples: [], differentiatingElements: [], constraints: [], dependencies: [],
        creativeOpportunities: [], transformationDirections: [],
        provenance: { providedByUser: [], aiInferences: [], unknowns: [], needsValidation: [] },
      }),
    }));
    const dna = await api<{ data: { analysis: { id: string } } }>(
      owner.jar, "POST", `/api/ideas/${ideaId}/dna`, {}, { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(dna.status).toBe(201);
    const dnaId = dna.body.data.analysis.id;

    // Create a reference + extracted element to pass as input.
    const ref = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Solar film study", sourceType: "web", sourceUrl: "https://example.org/film",
    });
    const el = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/references/${ref.body.data.id}/elements`, {
      label: "Foldable film", elementType: "material", content: "Foldable photovoltaic film",
    });
    expect(el.status).toBe(201);

    mock.setHandler(() => ({ content: validConceptGenerationJson() }));
    mock.requests.length = 0;
    const result = await generate(owner, ideaId, {
      body: { dnaAnalysisId: dnaId, elementIds: [el.body.data.id], instructions: "Focus on portability", count: 2 },
    });
    expect(result.status).toBe(201);
    const sent = mock.requests[0]!;
    const userMessage = sent.messages.find((m) => m.role === "user")!.content;
    expect(userMessage).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userMessage).toContain("Charge devices outdoors");
    expect(userMessage).toContain("Foldable photovoltaic film");
    expect(userMessage).toContain("Focus on portability");

    // A DNA analysis / element from another project is rejected (404).
    const otherOwner = await registerUser("cg-input-other");
    const otherProject = await createProject(otherOwner, "Other");
    const otherIdea = await createIdea(otherOwner, otherProject);
    const otherRef = await api<{ data: { id: string } }>(otherOwner.jar, "POST", `/api/projects/${otherProject}/references`, {
      title: "Other", sourceType: "web", sourceUrl: "https://example.org/other",
    });
    const otherEl = await api<{ data: { id: string } }>(otherOwner.jar, "POST", `/api/references/${otherRef.body.data.id}/elements`, {
      label: "Other", elementType: "other", content: "Other element",
    });
    expect((await generate(owner, ideaId, { body: { elementIds: [otherEl.body.data.id] } })).status).toBe(404);
    expect((await generate(owner, ideaId, { body: { dnaAnalysisId: crypto.randomUUID() } })).status).toBe(404);
    void otherIdea;
  });

  it("enforces roles, archived ideas, validation and idempotency", async () => {
    const owner = await registerUser("cg-role-owner");
    const editor = await registerUser("cg-role-editor");
    const viewer = await registerUser("cg-role-viewer");
    const outsider = await registerUser("cg-role-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    await addMember(owner, projectId, viewer.id, "viewer");
    const ideaId = await createIdea(owner, projectId);

    expect((await generate(viewer, ideaId)).status).toBe(403);
    expect((await generate(outsider, ideaId)).status).toBe(404);
    expect((await generate(owner, ideaId, { key: null })).status).toBe(422);
    expect((await generate(owner, ideaId, { body: { count: 99 } })).status).toBe(422);
    expect((await api(owner.jar, "POST", "/api/ideas/not-a-uuid/concepts/generate", {}, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(422);
    expect((await api(null, "POST", `/api/ideas/${ideaId}/concepts/generate`, {}, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(401);
    expect(mock.requests).toHaveLength(0);

    // Editor can generate; replay returns the same run without another call.
    const key = crypto.randomUUID();
    const first = await generate(editor, ideaId, { key });
    expect(first.status).toBe(201);
    expect(mock.requests).toHaveLength(1);
    const second = await generate(editor, ideaId, { key });
    expect(second.status).toBe(200);
    expect(second.body.data.replay).toBe(true);
    expect(second.body.data.runId).toBe(first.body.data.runId);
    expect(mock.requests).toHaveLength(1);

    // Archived idea rejected.
    expect((await api(owner.jar, "PATCH", `/api/ideas/${ideaId}`, { status: "archived" })).status).toBe(200);
    expect((await generate(owner, ideaId)).status).toBe(409);
  });

  it("rejects invalid AI output without persisting, and handles provider and persistence failures safely", async () => {
    const owner = await registerUser("cg-fail-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    // Invalid output (zero concepts).
    mock.setHandler(() => ({ content: JSON.stringify({ concepts: [], provenance: { providedByUser: [], aiInferences: [], unknowns: [], needsValidation: [] } }) }));
    const invalid = await generate(owner, ideaId);
    expect(invalid.status).toBe(502);
    expect((invalid.body as unknown as { error: { code: string } }).error.code).toBe("AI_INVALID_OUTPUT");
    expect((await admin.query("select count(*)::int as n from public.concepts where idea_id = $1", [ideaId])).rows[0].n).toBe(0);

    // Provider failure is mapped safely and leaves nothing persisted.
    mock.setHandler(() => ({ status: 500, body: { error: { message: "upstream secret detail" } } }));
    const failed = await generate(owner, ideaId);
    expect(failed.status).toBe(502);
    expect(JSON.stringify(failed.body)).not.toContain("upstream secret detail");

    // Persistence failure: the atomic RPC fails on the run insert, so neither
    // the run nor any concept is persisted and the request surfaces a 500.
    mock.setHandler(() => ({ content: validConceptGenerationJson() }));
    const key = crypto.randomUUID();
    const failedPersist = await withCreatedByInsertFailure(admin, "concept_generation_runs", owner.id, () =>
      generate(owner, ideaId, { key }),
    );
    expect(failedPersist.status).toBe(500);
    expect((failedPersist.body as unknown as { error: { code: string } }).error.code).toBe("INTERNAL_ERROR");
    expect((await admin.query("select count(*)::int as n from public.concept_generation_runs where idea_id = $1", [ideaId])).rows[0].n).toBe(0);
    expect((await admin.query("select count(*)::int as n from public.concepts where idea_id = $1", [ideaId])).rows[0].n).toBe(0);

    // The failed persistence did not complete the idempotency key, so a retry works.
    const retried = await generate(owner, ideaId, { key });
    expect(retried.status).toBe(201);
    expect(retried.body.data.replay).toBe(false);
  });

  it("concurrent duplicate generation requests trigger one provider call and one run", async () => {
    const owner = await registerUser("cg-concurrent-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const key = crypto.randomUUID();
    mock.setHandler(() => ({ content: validConceptGenerationJson(), delayMs: 400 }));

    const [a, b] = await Promise.all([generate(owner, ideaId, { key }), generate(owner, ideaId, { key })]);
    const statuses = [a.status, b.status].sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.every((s) => [200, 201, 409].includes(s))).toBe(true);
    expect(mock.requests).toHaveLength(1);
    expect((await admin.query("select count(*)::int as n from public.concept_generation_runs where idea_id = $1", [ideaId])).rows[0].n).toBe(1);
  });

  it("keeps a prior generation intact when a later generation runs (no overwrite)", async () => {
    const owner = await registerUser("cg-preserve-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const first = await generate(owner, ideaId);
    expect(first.status).toBe(201);
    mock.setHandler(() => ({ content: validConceptGenerationJson({ concepts: [{ title: "Second run concept", description: "d", differences: "x", benefits: "b", limitations: "l", nextSteps: "n", rationale: "r", assumptions: [], dependencies: [] }] }) }));
    const second = await generate(owner, ideaId);
    expect(second.status).toBe(201);
    expect(second.body.data.runId).not.toBe(first.body.data.runId);
    // Earlier concepts still exist with their original run id.
    const earlier = await admin.query("select generation_run_id, title from public.concepts where id = $1", [first.body.data.concepts[0]!.id]);
    expect(earlier.rows[0].generation_run_id).toBe(first.body.data.runId);
  });
});
