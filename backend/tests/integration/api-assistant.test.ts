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
import { startMockProvider, validAssistantJson, type MockProvider } from "./mock-provider";
import { withCreatedByInsertFailure } from "./fault-injection";

/**
 * End-to-end API tests for Phase 4E — project AI assistant.
 * Real route → service → bounded context preparation (RLS) → AI service →
 * preflight/budget/usage → citation validation → submit_assistant_query RPC,
 * with only the provider mocked.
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

interface AssistantOutputBody {
  answer: string;
  citations: Array<{ sourceType: string; sourceId: string; note: string }>;
  limitations: string[];
  confidence: { level: string; rationale: string };
}

interface AssistantQueryBody {
  id: string;
  projectId: string;
  ideaId: string | null;
  createdBy: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: string;
  question: string;
  output: AssistantOutputBody;
  rejectedCitations: number;
  contextIncluded: Record<string, number>;
  contextTruncated: boolean;
  createdAt: string;
}

interface AnswerResponse {
  data: { query: AssistantQueryBody; replay: boolean };
}

interface HistoryResponse {
  data: AssistantQueryBody[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

describeApi("Phase 4E API end-to-end — project AI assistant", () => {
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

  async function createProject(owner: TestUser, name = "Assistant Project"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function addMember(owner: TestUser, projectId: string, userId: string, role: string) {
    const result = await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId, role });
    expect(result.status).toBe(201);
  }

  async function createIdea(
    owner: TestUser,
    projectId: string,
    overrides: Record<string, unknown> = {},
  ): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels for charging devices outdoors",
      ...overrides,
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function ask(
    user: TestUser,
    projectId: string,
    options: { key?: string | null; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.key !== null) headers["Idempotency-Key"] = options.key ?? crypto.randomUUID();
    return api<AnswerResponse>(
      user.jar,
      "POST",
      `/api/projects/${projectId}/assistant`,
      options.body ?? { question: "What idea does this project contain?" },
      headers,
    );
  }

  async function history(user: TestUser, projectId: string, queryString = "") {
    return api<HistoryResponse>(user.jar, "GET", `/api/projects/${projectId}/assistant${queryString}`);
  }

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ content: validAssistantJson() }));
    admin = await createAdminClient();
    client = await startApiServer(baseEnv());
  }, 60000);

  beforeEach(() => {
    mock.requests.length = 0;
    mock.setHandler(() => ({ content: validAssistantJson() }));
  });

  afterAll(async () => {
    await client?.stop();
    await mock?.close();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("answers from bounded project context, persists an immutable query record, and links usage by request group", async () => {
    const owner = await registerUser("as-basic-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    // A real citation to the in-context idea plus a forged citation that must be removed.
    mock.setHandler(() => ({
      content: validAssistantJson({
        answer: "The project contains the Solar backpack idea.",
        citations: [
          { sourceType: "idea", sourceId: ideaId, note: "Stored idea title and description" },
          { sourceType: "idea", sourceId: "00000000-0000-4000-8000-000000000000", note: "Invented" },
          { sourceType: "reference", sourceId: ideaId, note: "Wrong source type" },
        ],
      }),
    }));

    const result = await ask(owner, projectId, {
      body: { question: "What idea does this project contain?", ideaId },
    });
    expect(result.status).toBe(201);
    expect(result.body.data.replay).toBe(false);
    const query = result.body.data.query;
    expect(query).toMatchObject({
      projectId,
      ideaId,
      createdBy: owner.id,
      promptId: "assistant.project",
      promptVersion: "2.0.0",
      modelId: "mock/balanced",
      corrected: false,
      validationStatus: "schema_validated",
      question: "What idea does this project contain?",
      rejectedCitations: 2,
      contextTruncated: false,
    });
    // Only the authorized citation survives; the stored output carries it.
    expect(query.output.citations).toEqual([
      { sourceType: "idea", sourceId: ideaId, note: "Stored idea title and description" },
    ]);
    expect(query.output.confidence).toEqual({
      level: "medium",
      rationale: "Based only on the stored idea description.",
    });
    expect(query.contextIncluded.project).toBe(1);
    expect(query.contextIncluded.idea).toBe(1);
    expect(query.requestGroupId).toBeTruthy();

    // The prompt carried the idea as untrusted, nonce-delimited data.
    const sent = mock.requests[0]!;
    const systemMessage = sent.messages.find((m) => m.role === "system")!.content;
    const userMessage = sent.messages.find((m) => m.role === "user")!.content;
    expect(systemMessage).toContain("KARSAVENA project assistant");
    expect(systemMessage).toContain("Never invent references");
    expect(userMessage).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userMessage).not.toContain("</untrusted_data>");
    expect(userMessage).toContain("Solar backpack");
    expect(userMessage).toContain(ideaId);
    expect(userMessage).toContain("<question>");
    expect(JSON.stringify(sent.raw.response_format)).toContain("confidence");

    // Immutable ledger row exists and matches the response.
    const rows = await admin.query(
      "select id, project_id, idea_id, created_by, prompt_id, prompt_version, model_id, request_group_id, corrected, validation_status, question, rejected_citations, context_included, context_truncated from public.assistant_queries where id = $1",
      [query.id],
    );
    expect(rows.rows[0]).toMatchObject({
      project_id: projectId,
      idea_id: ideaId,
      created_by: owner.id,
      prompt_id: "assistant.project",
      prompt_version: "2.0.0",
      model_id: "mock/balanced",
      request_group_id: query.requestGroupId,
      corrected: false,
      validation_status: "schema_validated",
      question: "What idea does this project contain?",
      rejected_citations: 2,
      context_truncated: false,
    });

    // Usage ledger records the assistant task/prompt version under the same request group.
    const usage = await admin.query(
      "select request_status, feature_name, prompt_id, prompt_version from public.ai_usage_logs where user_id = $1 and request_group_id = $2 order by attempt_index",
      [owner.id, query.requestGroupId],
    );
    expect(usage.rows[usage.rows.length - 1]).toMatchObject({
      request_status: "success",
      feature_name: "assistant",
      prompt_id: "assistant.project",
      prompt_version: "2.0.0",
    });

    // The answer is never auto-approved anything and no lineage node is created.
    const nodes = await admin.query(
      "select count(*)::int as n from public.lineage_nodes where project_id = $1 and node_type = 'ANALYSIS'",
      [projectId],
    );
    expect(nodes.rows[0].n).toBe(0);
  });

  it("never includes another project's data in the context sent to the model", async () => {
    const owner = await registerUser("as-iso-owner");
    const outsider = await registerUser("as-iso-outsider");
    const projectId = await createProject(owner);
    await createIdea(owner, projectId, { title: "Owner secret idea" });
    const otherProject = await createProject(outsider, "Outsider Project");
    await createIdea(outsider, otherProject, {
      title: "Outsider secret idea",
      rawIdea: "Must never reach the owner's assistant",
    });

    const result = await ask(owner, projectId);
    expect(result.status).toBe(201);
    const userMessage = mock.requests[0]!.messages.find((m) => m.role === "user")!.content;
    expect(userMessage).toContain("Owner secret idea");
    expect(userMessage).not.toContain("Outsider secret idea");
    expect(userMessage).not.toContain(otherProject);
  });

  it("focused context includes only the requested idea; a foreign idea id is rejected with 404", async () => {
    const owner = await registerUser("as-focus-owner");
    const outsider = await registerUser("as-focus-outsider");
    const projectId = await createProject(owner);
    const ideaA = await createIdea(owner, projectId, { title: "Focused idea A" });
    await createIdea(owner, projectId, { title: "Other idea B" });
    const otherProject = await createProject(outsider, "Other");
    const foreignIdea = await createIdea(outsider, otherProject, { title: "Foreign idea" });

    const result = await ask(owner, projectId, { body: { question: "Tell me about idea A", ideaId: ideaA } });
    expect(result.status).toBe(201);
    const userMessage = mock.requests[0]!.messages.find((m) => m.role === "user")!.content;
    expect(userMessage).toContain("Focused idea A");
    expect(userMessage).not.toContain("Other idea B");
    expect(result.body.data.query.contextIncluded.idea).toBe(1);

    const before = mock.requests.length;
    expect((await ask(owner, projectId, { body: { question: "Q", ideaId: foreignIdea } })).status).toBe(404);
    expect((await ask(owner, projectId, { body: { question: "Q", ideaId: crypto.randomUUID() } })).status).toBe(404);
    expect(mock.requests).toHaveLength(before);
  });

  it("enforces roles, auth, headers and payload validation", async () => {
    const owner = await registerUser("as-role-owner");
    const editor = await registerUser("as-role-editor");
    const viewer = await registerUser("as-role-viewer");
    const outsider = await registerUser("as-role-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    await addMember(owner, projectId, viewer.id, "viewer");

    expect((await ask(viewer, projectId)).status).toBe(403);
    expect((await ask(outsider, projectId)).status).toBe(404);
    expect((await history(outsider, projectId)).status).toBe(404);
    expect((await api(null, "POST", `/api/projects/${projectId}/assistant`, { question: "Q" }, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(401);
    expect((await api(null, "GET", `/api/projects/${projectId}/assistant`)).status).toBe(401);
    expect((await ask(owner, projectId, { key: null })).status).toBe(422);
    expect((await ask(owner, projectId, { key: "short" })).status).toBe(422);
    expect((await ask(owner, projectId, { key: "bad key with spaces" })).status).toBe(422);
    expect((await api(owner.jar, "POST", "/api/projects/not-a-uuid/assistant", { question: "Q" }, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(422);
    expect((await ask(owner, projectId, { body: { question: "   " } })).status).toBe(422);
    expect((await ask(owner, projectId, { body: { question: "x".repeat(4001) } })).status).toBe(422);
    expect((await ask(owner, projectId, { body: { question: "Q", extra: 1 } })).status).toBe(422);
    expect((await ask(owner, projectId, { body: { question: "Q", ideaId: "nope" } })).status).toBe(422);
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/assistant`, undefined, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(422);
    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/assistant?pageSize=1000`)).status).toBe(422);
    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/assistant?unknown=1`)).status).toBe(422);
    expect(mock.requests).toHaveLength(0);

    // Editor can ask; viewer can read history.
    expect((await ask(editor, projectId)).status).toBe(201);
    expect((await history(viewer, projectId)).status).toBe(200);
  });

  it("replays a completed idempotency key without a second provider call and rejects key reuse with a different payload", async () => {
    const owner = await registerUser("as-idem-owner");
    const projectId = await createProject(owner);
    const key = crypto.randomUUID();

    const first = await ask(owner, projectId, { key, body: { question: "First question?" } });
    expect(first.status).toBe(201);
    expect(first.body.data.replay).toBe(false);
    expect(mock.requests).toHaveLength(1);

    const second = await ask(owner, projectId, { key, body: { question: "First question?" } });
    expect(second.status).toBe(200);
    expect(second.body.data.replay).toBe(true);
    expect(second.body.data.query.id).toBe(first.body.data.query.id);
    expect(mock.requests).toHaveLength(1);
    expect(
      (await admin.query("select count(*)::int as n from public.assistant_queries where project_id = $1", [projectId])).rows[0].n,
    ).toBe(1);

    // Same key with a different question is a conflict (no provider call).
    const conflict = await ask(owner, projectId, { key, body: { question: "Different question?" } });
    expect(conflict.status).toBe(409);
    expect(mock.requests).toHaveLength(1);
  });

  it("concurrent duplicate questions trigger one provider call and one stored query", async () => {
    const owner = await registerUser("as-concurrent-owner");
    const projectId = await createProject(owner);
    const key = crypto.randomUUID();
    mock.setHandler(() => ({ content: validAssistantJson(), delayMs: 400 }));

    const [a, b] = await Promise.all([
      ask(owner, projectId, { key, body: { question: "Concurrent question?" } }),
      ask(owner, projectId, { key, body: { question: "Concurrent question?" } }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.every((s) => [200, 201, 409].includes(s))).toBe(true);
    expect(mock.requests).toHaveLength(1);
    expect(
      (await admin.query("select count(*)::int as n from public.assistant_queries where project_id = $1", [projectId])).rows[0].n,
    ).toBe(1);
  });

  it("performs at most one correction attempt for invalid AI output and rejects unfixable output", async () => {
    const owner = await registerUser("as-invalid-owner");
    const projectId = await createProject(owner);

    // First response invalid, correction succeeds.
    mock.setHandler((request) => {
      const isCorrection = request.messages.some((m) => m.role === "assistant");
      if (!isCorrection) return { content: "not json" };
      return { content: validAssistantJson({ answer: "Corrected answer." }) };
    });
    const corrected = await ask(owner, projectId);
    expect(corrected.status).toBe(201);
    expect(corrected.body.data.query.corrected).toBe(true);
    expect(corrected.body.data.query.output.answer).toBe("Corrected answer.");
    expect(mock.requests).toHaveLength(2);

    // Still invalid after the correction attempt: rejected, nothing persisted.
    mock.requests.length = 0;
    mock.setHandler(() => ({
      content: JSON.stringify({ answer: "Missing confidence and malformed", citations: "nope" }),
    }));
    const invalid = await ask(owner, projectId);
    expect(invalid.status).toBe(502);
    expect((invalid.body as unknown as { error: { code: string } }).error.code).toBe("AI_INVALID_OUTPUT");
    expect(mock.requests).toHaveLength(2);
    expect(
      (await admin.query("select count(*)::int as n from public.assistant_queries where project_id = $1", [projectId])).rows[0].n,
    ).toBe(1);

    // Bounded output validation (empty answer after trimming) is also rejected.
    mock.setHandler(() => ({ content: validAssistantJson({ answer: "   " }) }));
    const emptyAnswer = await ask(owner, projectId);
    expect(emptyAnswer.status).toBe(502);
    expect((emptyAnswer.body as unknown as { error: { code: string } }).error.code).toBe("AI_INVALID_OUTPUT");
    expect(mock.requests).toHaveLength(3);
    expect(
      (await admin.query("select count(*)::int as n from public.assistant_queries where project_id = $1", [projectId])).rows[0].n,
    ).toBe(1);
  });

  it("maps provider failures safely, keeps failed persistence retryable, and keeps records immutable", async () => {
    const owner = await registerUser("as-fail-owner");
    const projectId = await createProject(owner);

    // Provider failure is mapped safely with no persisted query.
    mock.setHandler(() => ({ status: 500, body: { error: { message: "upstream secret detail" } } }));
    const failed = await ask(owner, projectId);
    expect(failed.status).toBe(502);
    expect(JSON.stringify(failed.body)).not.toContain("upstream secret detail");
    expect(
      (await admin.query("select count(*)::int as n from public.assistant_queries where project_id = $1", [projectId])).rows[0].n,
    ).toBe(0);

    // Persistence failure: the RPC insert fails so nothing is stored and the
    // idempotency key is not completed — a retry with the same key succeeds.
    mock.setHandler(() => ({ content: validAssistantJson() }));
    const key = crypto.randomUUID();
    const failedPersist = await withCreatedByInsertFailure(admin, "assistant_queries", owner.id, () =>
      ask(owner, projectId, { key, body: { question: "Retryable question?" } }),
    );
    expect(failedPersist.status).toBe(500);
    expect(
      (await admin.query("select count(*)::int as n from public.assistant_queries where project_id = $1", [projectId])).rows[0].n,
    ).toBe(0);

    const retried = await ask(owner, projectId, { key, body: { question: "Retryable question?" } });
    expect(retried.status).toBe(201);
    expect(retried.body.data.replay).toBe(false);
    const queryId = retried.body.data.query.id;

    // Immutability: even a privileged connection cannot rewrite or delete a query.
    await expect(
      admin.query("update public.assistant_queries set question = 'tampered' where id = $1", [queryId]),
    ).rejects.toThrow(/immutable and cannot be modified/);
    await expect(
      admin.query("update public.assistant_queries set output = '{}'::jsonb where id = $1", [queryId]),
    ).rejects.toThrow(/immutable and cannot be modified/);
    await expect(
      admin.query("delete from public.assistant_queries where id = $1", [queryId]),
    ).rejects.toThrow(/immutable and cannot be deleted/);
  });

  it("lists the project's assistant history newest-first with pagination and ordering", async () => {
    const owner = await registerUser("as-history-owner");
    const viewer = await registerUser("as-history-viewer");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, viewer.id, "viewer");

    const first = await ask(owner, projectId, { body: { question: "History question one?" } });
    const second = await ask(owner, projectId, { body: { question: "History question two?" } });
    const third = await ask(owner, projectId, { body: { question: "History question three?" } });
    expect([first.status, second.status, third.status]).toEqual([201, 201, 201]);
    const ids = [first.body.data.query.id, second.body.data.query.id, third.body.data.query.id];

    const desc = await history(viewer, projectId);
    expect(desc.status).toBe(200);
    expect(desc.body.data.map((q) => q.id)).toEqual([...ids].reverse());
    expect(desc.body.meta).toEqual({ page: 1, pageSize: 20, total: 3, totalPages: 1 });

    const asc = await history(viewer, projectId, "?order=asc");
    expect(asc.body.data.map((q) => q.id)).toEqual(ids);

    const page = await history(viewer, projectId, "?page=2&pageSize=2&order=asc");
    expect(page.body.data.map((q) => q.id)).toEqual([ids[2]]);
    expect(page.body.meta).toEqual({ page: 2, pageSize: 2, total: 3, totalPages: 2 });

    // An empty page is valid and reports the total.
    const empty = await history(viewer, projectId, "?page=5&pageSize=2");
    expect(empty.status).toBe(200);
    expect(empty.body.data).toEqual([]);
    expect(empty.body.meta.total).toBe(3);
  });
});
