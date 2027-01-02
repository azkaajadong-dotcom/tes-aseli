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
  validElementExtractionJson,
  validReferenceDiscoveryJson,
  validTransformationJson,
  type MockProvider,
} from "./mock-provider";
import { withCreatedByInsertFailure } from "./fault-injection";

/**
 * End-to-end API tests for Phase 4C — reference intelligence.
 *
 * Covers:
 *  - POST/GET /api/references/[id]/extractions (AI element extraction with
 *    verbatim sourceExcerpt grounding, origin ai_suggestion, lineage)
 *  - POST/GET /api/projects/[id]/references/discover (research leads only;
 *    never references/URLs; human conversion with sourceSuggestionId)
 *  - POST/GET /api/elements/[id]/transformations (distinction preserved;
 *    TRANSFORMATION lineage node; no concept created)
 *
 * Real route → service → AI service → preflight/quota/usage → SECURITY
 * DEFINER RPC → lineage triggers, with only the provider mocked.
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

interface ExtractionBody {
  id: string;
  projectId: string;
  referenceId: string;
  createdBy: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: string;
  inputSource: string;
  inputSnapshot: Record<string, unknown>;
  extractedCount: number;
  rejectedCount: number;
  output: { elements: Array<Record<string, unknown>> };
}

interface ElementBody {
  id: string;
  referenceId: string;
  projectId: string;
  label: string;
  elementType: string;
  content: string;
  rationale: string | null;
  sourceExcerpt: string | null;
  extractionRunId: string | null;
  origin: string;
  approvedBy: string | null;
  approvedAt: string | null;
}

interface SuggestionBody {
  id: string;
  projectId: string;
  ideaId: string | null;
  discoveryRunId: string;
  title: string;
  sourceType: string;
  relevanceExplanation: string;
  searchKeywords: string[];
  whatToLookFor: string;
  verificationSteps: string[];
}

interface TransformationRunBody {
  id: string;
  projectId: string;
  elementId: string;
  promptId: string;
  promptVersion: string;
  modelId: string;
  origin: string;
  output: Record<string, unknown>;
}

interface ReferenceBody {
  id: string;
  origin: string;
  status: string;
  sourceSuggestionId: string | null;
}

describeApi("Phase 4C API end-to-end — reference intelligence", () => {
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

  async function createProject(owner: TestUser, name = "RefIntel Project"): Promise<string> {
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

  async function createReference(owner: TestUser, projectId: string, overrides: Record<string, unknown> = {}) {
    const result = await api<{ data: ReferenceBody }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Solar fabric study",
      sourceType: "academic",
      sourceUrl: "https://example.org/solar-fabric",
      summary:
        "The study describes a flexible thin-film solar cell laminated directly onto fabric for outdoor charging.",
      ...overrides,
    });
    expect(result.status).toBe(201);
    return result.body.data;
  }

  async function extract(
    user: TestUser,
    referenceId: string,
    options: { key?: string | null; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.key !== null) headers["Idempotency-Key"] = options.key ?? crypto.randomUUID();
    return api<{ data: { extraction: ExtractionBody; elements: ElementBody[]; corrected: boolean; replay: boolean } }>(
      user.jar,
      "POST",
      `/api/references/${referenceId}/extractions`,
      options.body ?? {},
      headers,
    );
  }

  async function discover(
    user: TestUser,
    projectId: string,
    options: { key?: string | null; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.key !== null) headers["Idempotency-Key"] = options.key ?? crypto.randomUUID();
    return api<{
      data: {
        runId: string;
        searchKeywords: string[];
        suggestions: SuggestionBody[];
        corrected: boolean;
        replay: boolean;
      };
    }>(
      user.jar,
      "POST",
      `/api/projects/${projectId}/references/discover`,
      options.body ?? {},
      headers,
    );
  }

  async function transform(
    user: TestUser,
    elementId: string,
    options: { key?: string | null; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.key !== null) headers["Idempotency-Key"] = options.key ?? crypto.randomUUID();
    return api<{ data: { transformation: TransformationRunBody; corrected: boolean; replay: boolean } }>(
      user.jar,
      "POST",
      `/api/elements/${elementId}/transformations`,
      options.body ?? {},
      headers,
    );
  }

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ content: validElementExtractionJson() }));
    admin = await createAdminClient();
    client = await startApiServer(baseEnv());
  }, 60000);

  beforeEach(() => {
    mock.requests.length = 0;
    mock.setHandler(() => ({ content: validElementExtractionJson() }));
  });

  afterAll(async () => {
    await client?.stop();
    await mock?.close();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  // -------------------------------------------------------------------------
  // Element extraction
  // -------------------------------------------------------------------------

  it("extracts grounded elements as AI suggestions, rejects invented quotes, records lineage, and is immutable", async () => {
    const owner = await registerUser("ri-extract-owner");
    const projectId = await createProject(owner);
    const reference = await createReference(owner, projectId);

    mock.setHandler(() => ({
      content: validElementExtractionJson({
        elements: [
          {
            label: "Flexible solar cell",
            elementType: "material",
            content: "The source describes a flexible thin-film solar cell laminated onto fabric.",
            rationale: "Could be adapted to a backpack surface.",
            sourceExcerpt: "flexible thin-film solar cell laminated directly onto fabric",
          },
          {
            label: "Invented efficiency claim",
            elementType: "other",
            content: "Claims 40% efficiency.",
            rationale: "Not in source.",
            sourceExcerpt: "conversion efficiency reaches forty percent outdoors",
          },
        ],
      }),
    }));

    const result = await extract(owner, reference.id);
    expect(result.status).toBe(201);
    expect(result.body.data.replay).toBe(false);
    const { extraction, elements } = result.body.data;
    expect(extraction).toMatchObject({
      projectId,
      referenceId: reference.id,
      createdBy: owner.id,
      promptId: "references.element_extraction",
      promptVersion: "2.0.0",
      modelId: "mock/balanced",
      corrected: false,
      validationStatus: "schema_validated",
      inputSource: "reference_summary",
      extractedCount: 1,
      rejectedCount: 1,
    });
    expect(extraction.inputSnapshot).toMatchObject({ inputSource: "reference_summary" });
    expect(extraction.output.elements).toHaveLength(1);
    expect(elements).toHaveLength(1);
    expect(elements[0]).toMatchObject({
      referenceId: reference.id,
      projectId,
      label: "Flexible solar cell",
      elementType: "material",
      sourceExcerpt: "flexible thin-film solar cell laminated directly onto fabric",
      extractionRunId: extraction.id,
      origin: "ai_suggestion",
      approvedBy: null,
      approvedAt: null,
    });

    // Prompt was sent as nonce-delimited untrusted data carrying the summary.
    const sent = mock.requests[0]!;
    const userMessage = sent.messages.find((m) => m.role === "user")!.content;
    expect(userMessage).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userMessage).toContain("laminated directly onto fabric");
    expect(JSON.stringify(sent.raw.response_format)).toContain("sourceExcerpt");

    // Usage ledger records the reference_extraction task/prompt version.
    const usage = await admin.query(
      "select feature_name, prompt_id, prompt_version, request_status from public.ai_usage_logs where user_id = $1 and request_group_id = $2 order by attempt_index",
      [owner.id, extraction.requestGroupId],
    );
    expect(usage.rows[usage.rows.length - 1]).toMatchObject({
      feature_name: "reference_extraction",
      prompt_id: "references.element_extraction",
      prompt_version: "2.0.0",
      request_status: "success",
    });

    // Lineage: REFERENCE node (human, approved) + EXTRACTED_ELEMENT node
    // (ai_suggestion, pending) with an EXTRACTED_FROM edge element -> reference.
    const nodes = await admin.query(
      "select id, node_type, origin, approval_status, ref_table, ref_id, label from public.lineage_nodes where project_id = $1",
      [projectId],
    );
    const refNode = nodes.rows.find((n) => n.node_type === "REFERENCE" && n.ref_id === reference.id);
    const elNode = nodes.rows.find((n) => n.node_type === "EXTRACTED_ELEMENT" && n.ref_id === elements[0]!.id);
    expect(refNode).toMatchObject({ origin: "human", approval_status: "approved", ref_table: "references" });
    expect(elNode).toMatchObject({ origin: "ai_suggestion", approval_status: "pending", ref_table: "extracted_elements" });
    expect(elNode.label).toContain("Extracted element");
    const edge = await admin.query(
      "select edge_type, origin, approval_status from public.lineage_edges where project_id = $1 and source_node_id = $2 and target_node_id = $3",
      [projectId, elNode.id, refNode.id],
    );
    expect(edge.rows[0]).toMatchObject({ edge_type: "EXTRACTED_FROM", origin: "ai_suggestion", approval_status: "pending" });

    // Listing extractions (any member) returns the immutable run.
    const viewer = await registerUser("ri-extract-viewer");
    await addMember(owner, projectId, viewer.id, "viewer");
    const list = await api<{ data: ExtractionBody[]; meta: { total: number } }>(
      viewer.jar,
      "GET",
      `/api/references/${reference.id}/extractions`,
    );
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0]!.id).toBe(extraction.id);

    // Immutability: even a privileged connection cannot rewrite/delete the run.
    await expect(
      admin.query("update public.reference_extractions set output = '{}'::jsonb where id = $1", [extraction.id]),
    ).rejects.toThrow(/immutable and cannot be modified/);
    await expect(
      admin.query("delete from public.reference_extractions where id = $1", [extraction.id]),
    ).rejects.toThrow(/immutable and cannot be deleted/);
    // AI-extracted elements are not approved automatically.
    const stored = await admin.query(
      "select origin, approved_by, approved_at, source_excerpt from public.extracted_elements where id = $1",
      [elements[0]!.id],
    );
    expect(stored.rows[0]).toMatchObject({ origin: "ai_suggestion", approved_by: null, approved_at: null });
  });

  it("uses user-supplied referenceText when provided and requires 20+ chars of source text", async () => {
    const owner = await registerUser("ri-extract-text-owner");
    const projectId = await createProject(owner);
    const reference = await createReference(owner, projectId, { summary: null });

    // No summary and no referenceText -> 422 before any provider call.
    expect((await extract(owner, reference.id)).status).toBe(422);
    expect((await extract(owner, reference.id, { body: { referenceText: "too short" } })).status).toBe(422);
    expect(mock.requests).toHaveLength(0);

    const text =
      "Field notes: the flexible thin-film solar cell laminated directly onto fabric survived repeated folding in a trial.";
    const result = await extract(owner, reference.id, { body: { referenceText: text } });
    expect(result.status).toBe(201);
    expect(result.body.data.extraction.inputSource).toBe("user_text");
    const userMessage = mock.requests[0]!.messages.find((m) => m.role === "user")!.content;
    expect(userMessage).toContain("survived repeated folding");
  });

  it("rejects invalid extraction output and ungrounded-only output safely, and handles persistence failure retryably", async () => {
    const owner = await registerUser("ri-extract-fail-owner");
    const projectId = await createProject(owner);
    const reference = await createReference(owner, projectId);

    // Invalid schema.
    mock.setHandler(() => ({ content: JSON.stringify({ elements: [{ label: "x" }] }) }));
    const invalid = await extract(owner, reference.id);
    expect(invalid.status).toBe(502);
    expect((invalid.body as unknown as { error: { code: string } }).error.code).toBe("AI_INVALID_OUTPUT");
    expect(
      (await admin.query("select count(*)::int as n from public.reference_extractions where reference_id = $1", [reference.id])).rows[0].n,
    ).toBe(0);

    // Valid schema but no grounded quote: zero elements persisted, rejectedCount counts it.
    mock.setHandler(() => ({
      content: validElementExtractionJson({
        elements: [
          {
            label: "Ungrounded",
            elementType: "other",
            content: "Not in the source at all.",
            rationale: "r",
            sourceExcerpt: "this sentence never appears in the reference",
          },
        ],
      }),
    }));
    const ungrounded = await extract(owner, reference.id);
    expect(ungrounded.status).toBe(201);
    expect(ungrounded.body.data.elements).toHaveLength(0);
    expect(ungrounded.body.data.extraction.rejectedCount).toBe(1);
    expect(ungrounded.body.data.extraction.extractedCount).toBe(0);

    // Persistence failure via RPC: nothing persisted; the idempotency key is
    // not completed so a retry with the same key succeeds.
    mock.setHandler(() => ({ content: validElementExtractionJson() }));
    const key = crypto.randomUUID();
    const failed = await withCreatedByInsertFailure(admin, "reference_extractions", owner.id, () =>
      extract(owner, reference.id, { key }),
    );
    expect(failed.status).toBe(500);
    const retried = await extract(owner, reference.id, { key });
    expect(retried.status).toBe(201);
    expect(retried.body.data.replay).toBe(false);
  });

  it("extraction enforces roles, auth, header/body validation, idea scoping and idempotency", async () => {
    const owner = await registerUser("ri-extract-role-owner");
    const editor = await registerUser("ri-extract-role-editor");
    const viewer = await registerUser("ri-extract-role-viewer");
    const outsider = await registerUser("ri-extract-role-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    await addMember(owner, projectId, viewer.id, "viewer");
    const reference = await createReference(owner, projectId);
    const ideaId = await createIdea(owner, projectId);

    const otherProject = await createProject(outsider, "Other");
    const otherIdea = await createIdea(outsider, otherProject);

    expect((await extract(viewer, reference.id)).status).toBe(403);
    expect((await extract(outsider, reference.id)).status).toBe(404);
    expect((await api(outsider.jar, "GET", `/api/references/${reference.id}/extractions`)).status).toBe(404);
    expect((await extract(owner, reference.id, { key: null })).status).toBe(422);
    expect((await extract(owner, reference.id, { key: "short" })).status).toBe(422);
    expect((await api(owner.jar, "POST", "/api/references/not-a-uuid/extractions", {}, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(422);
    expect((await api(null, "POST", `/api/references/${reference.id}/extractions`, {}, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(401);
    expect((await api(owner.jar, "GET", `/api/references/${reference.id}/extractions?pageSize=1000`)).status).toBe(422);
    expect((await extract(owner, crypto.randomUUID())).status).toBe(404);
    // Cross-project idea is rejected before any provider call.
    expect((await extract(owner, reference.id, { body: { ideaId: otherIdea } })).status).toBe(404);
    expect(mock.requests).toHaveLength(0);

    // Editor can extract; idea in the same project is included as context.
    const key = crypto.randomUUID();
    const first = await extract(editor, reference.id, { key, body: { ideaId } });
    expect(first.status).toBe(201);
    const userMessage = mock.requests[0]!.messages.find((m) => m.role === "user")!.content;
    expect(userMessage).toContain("Solar backpack");

    // Idempotent replay (200) returns the same extraction without a new call.
    const second = await extract(editor, reference.id, { key, body: { ideaId } });
    expect(second.status).toBe(200);
    expect(second.body.data.replay).toBe(true);
    expect(second.body.data.extraction.id).toBe(first.body.data.extraction.id);
    expect(mock.requests).toHaveLength(1);

    // Same key, different body -> conflict.
    const conflict = await extract(editor, reference.id, { key, body: { ideaId: undefined, referenceText: "A completely different reference text passage for the run." } });
    expect(conflict.status).toBe(409);
    expect(mock.requests).toHaveLength(1);
  });

  it("concurrent duplicate extraction requests trigger one provider call and one run", async () => {
    const owner = await registerUser("ri-extract-concurrent-owner");
    const projectId = await createProject(owner);
    const reference = await createReference(owner, projectId);
    const key = crypto.randomUUID();
    mock.setHandler(() => ({ content: validElementExtractionJson(), delayMs: 400 }));

    const [a, b] = await Promise.all([
      extract(owner, reference.id, { key }),
      extract(owner, reference.id, { key }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.every((s) => [200, 201, 409].includes(s))).toBe(true);
    expect(mock.requests).toHaveLength(1);
    expect(
      (await admin.query("select count(*)::int as n from public.reference_extractions where reference_id = $1", [reference.id])).rows[0].n,
    ).toBe(1);
  });

  // -------------------------------------------------------------------------
  // Reference discovery
  // -------------------------------------------------------------------------

  it("discovers research leads (never references/URLs), stores them as suggestions, and converts one to a reference only with human source info", async () => {
    const owner = await registerUser("ri-discover-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    mock.setHandler(() => ({ content: validReferenceDiscoveryJson() }));
    const result = await discover(owner, projectId, { body: { ideaId, searchKeywords: ["solar backpack"], count: 2 } });
    expect(result.status).toBe(201);
    expect(result.body.data.replay).toBe(false);
    expect(result.body.data.runId).toBeTruthy();
    expect(result.body.data.searchKeywords).toEqual(["flexible photovoltaic fabric", "portable solar charging"]);
    expect(result.body.data.suggestions).toHaveLength(2);
    const first = result.body.data.suggestions[0]!;
    expect(first).toMatchObject({
      projectId,
      ideaId,
      discoveryRunId: result.body.data.runId,
      sourceType: "academic",
    });
    expect(first.verificationSteps.length).toBeGreaterThan(0);
    expect(first).not.toHaveProperty("sourceUrl");

    // The prompt carries the idea context as untrusted data and asks for no
    // specific source identities.
    const sent = mock.requests[0]!;
    const systemMessage = sent.messages.find((m) => m.role === "system")!.content;
    const userMessage = sent.messages.find((m) => m.role === "user")!.content;
    expect(systemMessage).toContain("Do NOT output URLs");
    expect(userMessage).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userMessage).toContain("Solar backpack");

    // The discovery run row and suggestion rows exist; NO reference was
    // created by discovery.
    const run = await admin.query(
      "select prompt_id, prompt_version, model_id, validation_status, created_by from public.reference_discovery_runs where id = $1",
      [result.body.data.runId],
    );
    expect(run.rows[0]).toMatchObject({
      prompt_id: "references.discovery",
      prompt_version: "1.1.0",
      model_id: "mock/balanced",
      validation_status: "schema_validated",
      created_by: owner.id,
    });
    expect(
      (await admin.query("select count(*)::int as n from public.references where project_id = $1", [projectId])).rows[0].n,
    ).toBe(0);

    // Listing suggestions is RLS-scoped and filterable by idea.
    const viewer = await registerUser("ri-discover-viewer");
    await addMember(owner, projectId, viewer.id, "viewer");
    const list = await api<{ data: SuggestionBody[]; meta: { total: number } }>(
      viewer.jar,
      "GET",
      `/api/projects/${projectId}/references/discover?ideaId=${ideaId}`,
    );
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(2);

    // A human turns one lead into a real reference with actual source info:
    // it is origin = ai_suggestion, status = suggested (pending approval),
    // linked back to the suggestion, and the lineage REFERENCE node is pending.
    const created = await api<{ data: ReferenceBody }>(
      owner.jar,
      "POST",
      `/api/projects/${projectId}/references`,
      {
        title: "A real study on flexible photovoltaics",
        sourceType: "academic",
        sourceUrl: "https://example.org/real-study",
        author: "Verified Author",
        sourceSuggestionId: first.id,
      },
    );
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      origin: "ai_suggestion",
      status: "suggested",
      sourceSuggestionId: first.id,
    });
    const pendingNode = await admin.query(
      "select origin, approval_status from public.lineage_nodes where project_id = $1 and ref_table = 'references' and ref_id = $2",
      [projectId, created.body.data.id],
    );
    expect(pendingNode.rows[0]).toMatchObject({ origin: "ai_suggestion", approval_status: "pending" });

    // Explicit human approval moves the suggestion-backed reference to
    // approved and mirrors approval onto its lineage node.
    const approved = await api<{ data: ReferenceBody }>(
      owner.jar,
      "POST",
      `/api/references/${created.body.data.id}/decision`,
      { decision: "approve" },
    );
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe("approved");
    const approvedNode = await admin.query(
      "select approval_status, approved_by from public.lineage_nodes where project_id = $1 and ref_table = 'references' and ref_id = $2",
      [projectId, created.body.data.id],
    );
    expect(approvedNode.rows[0]).toMatchObject({ approval_status: "approved", approved_by: owner.id });

    // A suggestion from another project cannot be referenced.
    const outsider = await registerUser("ri-discover-outsider");
    const otherProject = await createProject(outsider, "Other");
    const crossRef = await api(outsider.jar, "POST", `/api/projects/${otherProject}/references`, {
      title: "Cross",
      sourceType: "web",
      sourceUrl: "https://example.org/cross",
      sourceSuggestionId: first.id,
    });
    expect(crossRef.status).toBe(404);

    // Immutability of the discovery ledgers.
    await expect(
      admin.query("update public.reference_discovery_runs set output = '{}'::jsonb where id = $1", [result.body.data.runId]),
    ).rejects.toThrow(/immutable and cannot be modified/);
    await expect(
      admin.query("delete from public.reference_suggestions where id = $1", [first.id]),
    ).rejects.toThrow(/immutable and cannot be deleted/);
  });

  it("discovery validates payloads/roles/idempotency and rejects invalid AI output without persisting", async () => {
    const owner = await registerUser("ri-disc-role-owner");
    const viewer = await registerUser("ri-disc-role-viewer");
    const outsider = await registerUser("ri-disc-role-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, viewer.id, "viewer");

    expect((await discover(viewer, projectId)).status).toBe(403);
    expect((await discover(outsider, projectId)).status).toBe(404);
    expect((await discover(owner, projectId, { key: null })).status).toBe(422);
    expect((await discover(owner, projectId, { body: { count: 99 } })).status).toBe(422);
    expect((await discover(owner, projectId, { body: { sourceUrl: "https://example.org" } })).status).toBe(422);
    expect((await discover(owner, projectId, { body: { ideaId: crypto.randomUUID() } })).status).toBe(404);
    expect((await api(null, "POST", `/api/projects/${projectId}/references/discover`, {}, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(401);
    expect(mock.requests).toHaveLength(0);

    // Invalid AI output -> 502, nothing persisted.
    mock.setHandler(() => ({ content: JSON.stringify({ searchKeywords: [], suggestions: [{ title: "" }] }) }));
    const invalid = await discover(owner, projectId);
    expect(invalid.status).toBe(502);
    expect((invalid.body as unknown as { error: { code: string } }).error.code).toBe("AI_INVALID_OUTPUT");
    expect(
      (await admin.query("select count(*)::int as n from public.reference_discovery_runs where project_id = $1", [projectId])).rows[0].n,
    ).toBe(0);

    // Idempotent replay: one new provider call for the first request, none
    // for the replay. (Baseline counted from here; the invalid-output attempt
    // above is not part of this assertion.)
    mock.setHandler(() => ({ content: validReferenceDiscoveryJson() }));
    mock.requests.length = 0;
    const key = crypto.randomUUID();
    const first = await discover(owner, projectId, { key });
    expect(first.status).toBe(201);
    const second = await discover(owner, projectId, { key });
    expect(second.status).toBe(200);
    expect(second.body.data.replay).toBe(true);
    expect(second.body.data.runId).toBe(first.body.data.runId);
    expect(mock.requests).toHaveLength(1);
  });

  it("recovers from the two production discovery failures: 5 over-long sourceTypes are normalized and persisted, and invalid JSON is corrected once", async () => {
    const owner = await registerUser("ri-disc-regression-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    // Regression 1 (production 2027-01-02 12:28:53): all five sourceType
    // values exceed the 60-character database limit. They must be normalized
    // to <= 60 chars and persisted, not rejected with AI_INVALID_OUTPUT.
    const overLongTypes = [
      "Peer-reviewed academic journal articles and systematic literature reviews on flexible photovoltaic materials",
      "Government and intergovernmental standards documents, technical regulations and certification frameworks",
      "Independent industry and market research reports covering wearable energy harvesting and portable power",
      "Institutional heritage inventories, museum collection catalogues and ethnographic documentation records",
      "Manufacturer product datasheets, safety certificates and publicly available technical specification sheets",
    ];
    mock.setHandler(() => ({
      content: JSON.stringify({
        searchKeywords: ["flexible photovoltaic"],
        suggestions: overLongTypes.map((sourceType, index) => ({
          title: `Lead ${index + 1}`,
          sourceType,
          relevanceExplanation: "Relevant lead.",
          searchKeywords: ["flexible photovoltaic"],
          whatToLookFor: "What to look for.",
          verificationSteps: ["Verify it exists."],
        })),
      }),
    }));
    mock.requests.length = 0;
    const normalized = await discover(owner, projectId, { body: { ideaId, count: 5 } });
    expect(normalized.status).toBe(201);
    expect(normalized.body.data.suggestions).toHaveLength(5);
    for (const suggestion of normalized.body.data.suggestions) {
      expect(suggestion.sourceType.length).toBeGreaterThanOrEqual(1);
      expect(suggestion.sourceType.length).toBeLessThanOrEqual(60);
    }
    // Persisted rows satisfy the DB constraint and keep the leading meaning.
    const rows = await admin.query(
      "select source_type, char_length(source_type) as len from public.reference_suggestions where discovery_run_id = $1 order by title",
      [normalized.body.data.runId],
    );
    expect(rows.rows).toHaveLength(5);
    for (const row of rows.rows) {
      expect(row.len).toBeGreaterThanOrEqual(1);
      expect(row.len).toBeLessThanOrEqual(60);
    }
    expect(String(rows.rows[0]!.source_type)).toContain("Peer-reviewed academic journal");
    // Exactly one provider call — the over-long labels no longer trigger a correction retry.
    expect(mock.requests).toHaveLength(1);

    // Regression 2 (production 2027-01-02 12:28:15): first attempt is invalid
    // JSON; the single controlled correction retry returns valid JSON and the
    // request succeeds.
    let call = 0;
    mock.setHandler(() => {
      call += 1;
      if (call === 1) return { content: '{"searchKeywords":["solar"],"suggestions":[{"title":"cut off' };
      return { content: validReferenceDiscoveryJson() };
    });
    mock.requests.length = 0;
    const corrected = await discover(owner, projectId, { body: { ideaId, count: 2 } });
    expect(corrected.status).toBe(201);
    expect(corrected.body.data.corrected).toBe(true);
    expect(corrected.body.data.suggestions).toHaveLength(2);
    expect(mock.requests).toHaveLength(2);
  });

  it("keeps sequential discovery runs separate: run-scoped listing, latest-run summaries, requested count cap and recorded search direction", async () => {
    const owner = await registerUser("ri-disc-runs-owner");
    const projectId = await createProject(owner);

    // Run 1: two leads, with a specific search direction.
    mock.setHandler(() => ({ content: validReferenceDiscoveryJson() }));
    const run1 = await discover(owner, projectId, {
      body: { count: 2, instructions: "Search direction: stick ps/pc" },
    });
    expect(run1.status).toBe(201);
    expect(run1.body.data.suggestions).toHaveLength(2);
    const run1Id = run1.body.data.runId;

    // Run 2: a different topic (3 leads returned by the model, but count = 1).
    mock.setHandler(() => ({
      content: validReferenceDiscoveryJson({
        searchKeywords: ["traditional craft"],
        suggestions: [
          {
            title: "Craft ethnographies",
            sourceType: "academic",
            relevanceExplanation: "Craft practice context.",
            searchKeywords: ["craft ethnography"],
            whatToLookFor: "Practice descriptions.",
            verificationSteps: ["Confirm the publication exists in a library index"],
          },
          {
            title: "Craft museum catalogues",
            sourceType: "museum catalogue",
            relevanceExplanation: "Catalogue of craft objects.",
            searchKeywords: ["craft museum"],
            whatToLookFor: "Object descriptions.",
            verificationSteps: ["Verify the museum catalogue entry"],
          },
          {
            title: "Regional craft inventories",
            sourceType: "government register",
            relevanceExplanation: "Inventory of local crafts.",
            searchKeywords: ["craft inventory"],
            whatToLookFor: "Regional listings.",
            verificationSteps: ["Verify the registry entry"],
          },
        ],
      }),
    }));
    const run2 = await discover(owner, projectId, {
      body: { count: 1, instructions: "Search direction: traditional craft" },
    });
    expect(run2.status).toBe(201);
    // Only the requested number of leads is persisted and returned.
    expect(run2.body.data.suggestions).toHaveLength(1);
    expect(run2.body.data.suggestions[0]!.discoveryRunId).toBe(run2.body.data.runId);
    expect(run2.body.data.suggestions[0]!.title).toBe("Craft ethnographies");

    // The two runs never mix: run 1's leads and run 2's lead stay separate.
    const run1View = await api<{ data: SuggestionBody[]; meta: { total: number } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/references/discover?discoveryRunId=${run1Id}`,
    );
    expect(run1View.status).toBe(200);
    expect(run1View.body.meta.total).toBe(2);
    expect(run1View.body.data.every((s) => s.discoveryRunId === run1Id)).toBe(true);

    const run2View = await api<{ data: SuggestionBody[]; meta: { total: number } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/references/discover?discoveryRunId=${run2.body.data.runId}`,
    );
    expect(run2View.status).toBe(200);
    expect(run2View.body.meta.total).toBe(1);
    expect(run2View.body.data[0]!.discoveryRunId).toBe(run2.body.data.runId);

    // The unscoped history still holds every run's leads (nothing deleted).
    const history = await api<{ data: SuggestionBody[]; meta: { total: number } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/references/discover?pageSize=100`,
    );
    expect(history.status).toBe(200);
    expect(history.body.meta.total).toBe(3);

    // The runs endpoint lists runs newest-first with per-run counts and the
    // recorded search direction so the UI can rebuild the latest run's view.
    const runs = await api<{
      data: {
        runs: Array<{
          id: string;
          discoveryRunId: string;
          searchKeywords: string[];
          instructions: string | null;
          requestedCount: number | null;
          suggestionCount: number;
        }>;
        hasMore: boolean;
      };
    }>(owner.jar, "GET", `/api/projects/${projectId}/references/discover/runs`);
    expect(runs.status).toBe(200);
    expect(runs.body.data.hasMore).toBe(false);
    expect(runs.body.data.runs.map((r) => r.discoveryRunId)).toEqual([run2.body.data.runId, run1Id]);
    expect(runs.body.data.runs[0]).toMatchObject({
      instructions: "Search direction: traditional craft",
      requestedCount: 1,
      suggestionCount: 1,
    });
    expect(runs.body.data.runs[1]).toMatchObject({
      instructions: "Search direction: stick ps/pc",
      requestedCount: 2,
      suggestionCount: 2,
    });

    // A viewer may read runs (content:read) but an outsider cannot.
    const viewer = await registerUser("ri-disc-runs-viewer");
    await addMember(owner, projectId, viewer.id, "viewer");
    expect((await api(viewer.jar, "GET", `/api/projects/${projectId}/references/discover/runs`)).status).toBe(200);
    const outsider = await registerUser("ri-disc-runs-outsider");
    expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/references/discover/runs`)).status).toBe(404);
    expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/references/discover?discoveryRunId=${run1Id}`)).status).toBe(404);
  });

  // -------------------------------------------------------------------------
  // Transformation opportunities
  // -------------------------------------------------------------------------

  it("proposes a transformation for an extracted element with TRANSFORMATION lineage and never creates a concept", async () => {
    const owner = await registerUser("ri-transform-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const reference = await createReference(owner, projectId);

    // Create an extracted element (AI path).
    mock.setHandler(() => ({ content: validElementExtractionJson() }));
    const extracted = await extract(owner, reference.id);
    expect(extracted.status).toBe(201);
    const element = extracted.body.data.elements[0]!;

    // Propose a transformation.
    mock.setHandler(() => ({ content: validTransformationJson() }));
    const result = await transform(owner, element.id, { body: { ideaId } });
    expect(result.status).toBe(201);
    expect(result.body.data.replay).toBe(false);
    const transformation = result.body.data.transformation;
    expect(transformation).toMatchObject({
      projectId,
      elementId: element.id,
      promptId: "references.transformation_opportunity",
      promptVersion: "1.0.0",
      modelId: "mock/balanced",
      origin: "ai_suggestion",
    });
    expect(transformation.output).toMatchObject({
      originalCharacteristic: "A flexible thin-film solar cell laminated onto fabric.",
      couldInspireConcept: "A foldable solar flap on a backpack.",
    });
    expect(transformation.output).toHaveProperty("provenance");

    // The prompt receives the element content + excerpt as untrusted data.
    const sent = mock.requests[1]!;
    const userMessage = sent.messages.find((m) => m.role === "user")!.content;
    expect(userMessage).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userMessage).toContain("laminated directly onto fabric");
    expect(userMessage).toContain("Solar backpack");

    // Lineage: TRANSFORMATION node (ai_suggestion, pending) with a
    // TRANSFORMED_INTO edge from the source element node.
    const nodes = await admin.query(
      "select id, node_type, origin, approval_status, ref_table, ref_id, label from public.lineage_nodes where project_id = $1",
      [projectId],
    );
    const trNode = nodes.rows.find((n) => n.node_type === "TRANSFORMATION" && n.ref_id === transformation.id);
    expect(trNode).toMatchObject({
      origin: "ai_suggestion",
      approval_status: "pending",
      ref_table: "element_transformation_runs",
    });
    expect(trNode.label).toContain("AI transformation proposal");
    const elNode = nodes.rows.find((n) => n.node_type === "EXTRACTED_ELEMENT" && n.ref_id === element.id);
    const trEdge = await admin.query(
      "select edge_type, origin, approval_status from public.lineage_edges where project_id = $1 and source_node_id = $2 and target_node_id = $3",
      [projectId, elNode.id, trNode.id],
    );
    expect(trEdge.rows[0]).toMatchObject({
      edge_type: "TRANSFORMED_INTO",
      origin: "ai_suggestion",
      approval_status: "pending",
    });

    // No concept was created or approved by the transformation.
    expect(
      (await admin.query("select count(*)::int as n from public.concepts where project_id = $1", [projectId])).rows[0].n,
    ).toBe(0);

    // Listing runs for the element (any member) returns the immutable run.
    const list = await api<{ data: TransformationRunBody[]; meta: { total: number } }>(
      owner.jar,
      "GET",
      `/api/elements/${element.id}/transformations`,
    );
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0]!.id).toBe(transformation.id);

    await expect(
      admin.query("update public.element_transformation_runs set output = '{}'::jsonb where id = $1", [transformation.id]),
    ).rejects.toThrow(/immutable and cannot be modified/);
  });

  it("transformation validates roles/auth/idempotency, handles invalid output and persistence failure retryably", async () => {
    const owner = await registerUser("ri-tr-fail-owner");
    const viewer = await registerUser("ri-tr-fail-viewer");
    const outsider = await registerUser("ri-tr-fail-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, viewer.id, "viewer");
    const reference = await createReference(owner, projectId);

    mock.setHandler(() => ({ content: validElementExtractionJson() }));
    const extracted = await extract(owner, reference.id);
    const element = extracted.body.data.elements[0]!;

    expect((await transform(viewer, element.id)).status).toBe(403);
    expect((await transform(outsider, element.id)).status).toBe(404);
    expect((await transform(owner, element.id, { key: null })).status).toBe(422);
    expect((await transform(owner, element.id, { body: { instructions: "x".repeat(2001) } })).status).toBe(422);
    expect((await api(null, "POST", `/api/elements/${element.id}/transformations`, {}, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(401);
    expect((await transform(owner, crypto.randomUUID())).status).toBe(404);
    expect(mock.requests).toHaveLength(1);

    // Invalid output -> 502 with nothing persisted.
    mock.setHandler(() => ({ content: JSON.stringify({ originalCharacteristic: "x" }) }));
    const invalid = await transform(owner, element.id);
    expect(invalid.status).toBe(502);
    expect((invalid.body as unknown as { error: { code: string } }).error.code).toBe("AI_INVALID_OUTPUT");
    expect(
      (await admin.query("select count(*)::int as n from public.element_transformation_runs where element_id = $1", [element.id])).rows[0].n,
    ).toBe(0);

    // Persistence failure is retryable with the same key.
    mock.setHandler(() => ({ content: validTransformationJson() }));
    const key = crypto.randomUUID();
    const failed = await withCreatedByInsertFailure(admin, "element_transformation_runs", owner.id, () =>
      transform(owner, element.id, { key }),
    );
    expect(failed.status).toBe(500);
    const retried = await transform(owner, element.id, { key });
    expect(retried.status).toBe(201);
    expect(retried.body.data.replay).toBe(false);

    // Replay without a second provider call.
    const replay = await transform(owner, element.id, { key });
    expect(replay.status).toBe(200);
    expect(replay.body.data.replay).toBe(true);
    expect(replay.body.data.transformation.id).toBe(retried.body.data.transformation.id);
  });

  it("deleting an element or reference removes its derived lineage nodes and cascades its ledgers", async () => {
    const owner = await registerUser("ri-cascade-owner");
    const projectId = await createProject(owner);
    const reference = await createReference(owner, projectId);

    mock.setHandler(() => ({ content: validElementExtractionJson() }));
    const extracted = await extract(owner, reference.id);
    const element = extracted.body.data.elements[0]!;
    mock.setHandler(() => ({ content: validTransformationJson() }));
    const transformed = await transform(owner, element.id);
    expect(transformed.status).toBe(201);

    // Delete the element: its lineage node and transformation run cascade.
    const deleted = await api(owner.jar, "DELETE", `/api/elements/${element.id}`);
    expect(deleted.status).toBe(204);
    const nodesAfterElement = await admin.query(
      "select node_type, ref_id from public.lineage_nodes where project_id = $1",
      [projectId],
    );
    expect(nodesAfterElement.rows.some((n) => n.node_type === "EXTRACTED_ELEMENT")).toBe(false);
    expect(nodesAfterElement.rows.some((n) => n.node_type === "TRANSFORMATION")).toBe(false);
    expect(nodesAfterElement.rows.some((n) => n.node_type === "REFERENCE")).toBe(true);
    expect(
      (await admin.query("select count(*)::int as n from public.element_transformation_runs where element_id = $1", [element.id])).rows[0].n,
    ).toBe(0);

    // Re-extract, then delete the reference: extractions cascade and the
    // REFERENCE lineage node is removed.
    mock.setHandler(() => ({ content: validElementExtractionJson() }));
    const extractedAgain = await extract(owner, reference.id);
    expect(extractedAgain.status).toBe(201);
    const secondElement = extractedAgain.body.data.elements[0]!;
    expect(secondElement).toBeTruthy();
    const deletedRef = await api(owner.jar, "DELETE", `/api/references/${reference.id}`);
    expect(deletedRef.status).toBe(204);
    const nodesAfterRef = await admin.query(
      "select node_type from public.lineage_nodes where project_id = $1 and ref_table in ('references', 'extracted_elements')",
      [projectId],
    );
    expect(nodesAfterRef.rows).toHaveLength(0);
    expect(
      (await admin.query("select count(*)::int as n from public.reference_extractions where reference_id = $1", [reference.id])).rows[0].n,
    ).toBe(0);
  });
});
