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
  validEvaluationSuggestionJson,
  type MockProvider,
} from "./mock-provider";
import { withCreatedByInsertFailure } from "./fault-injection";

/**
 * End-to-end API tests for Phase R3 — AI evaluation suggestions.
 *
 * Real route → service → AI service → preflight/quota/usage → SECURITY
 * DEFINER persist_evaluation_suggestions RPC → immutable AI prediction rows
 * (data_classification = 'ai_prediction') → lineage/activity triggers, with
 * only the provider mocked.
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

interface EvaluationBody {
  id: string;
  projectId: string;
  conceptId: string | null;
  ideaId: string | null;
  evaluationType: string;
  dataClassification: string;
  validationOutcome: string | null;
  title: string;
  content: string;
  score: number | null;
  sourceModel: string | null;
  suggestionRunId: string | null;
  createdBy: string | null;
}

interface RunBody {
  id: string;
  projectId: string;
  conceptId: string;
  createdBy: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: string;
}

describeApi("Phase R3 API end-to-end — AI evaluation suggestions", () => {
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

  async function createProject(owner: TestUser, name = "Eval Suggestion Project"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function addMember(owner: TestUser, projectId: string, userId: string, role: string) {
    const result = await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId, role });
    expect(result.status).toBe(201);
  }

  async function createConcept(owner: TestUser, projectId: string, title = "Foldable solar flap"): Promise<string> {
    const idea = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels for charging devices outdoors",
    });
    expect(idea.status).toBe(201);
    const concept = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/ideas/${idea.body.data.id}/concepts`, {
      title,
      description: "A backpack flap with a flexible solar cell laminated onto fabric.",
    });
    expect(concept.status).toBe(201);
    return concept.body.data.id;
  }

  async function suggest(
    user: TestUser,
    conceptId: string,
    options: { key?: string | null; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.key !== null) headers["Idempotency-Key"] = options.key ?? crypto.randomUUID();
    return api<{
      data: { run: RunBody; evaluations: EvaluationBody[]; corrected: boolean; replay: boolean };
    }>(
      user.jar,
      "POST",
      `/api/concepts/${conceptId}/evaluations/suggest`,
      options.body ?? {},
      headers,
    );
  }

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ content: validEvaluationSuggestionJson() }));
    admin = await createAdminClient();
    client = await startApiServer(baseEnv());
  }, 60000);

  beforeEach(() => {
    mock.requests.length = 0;
    mock.setHandler(() => ({ content: validEvaluationSuggestionJson() }));
  });

  afterAll(async () => {
    await client?.stop();
    await mock?.close();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("persists AI evaluation suggestions as immutable ai_prediction rows, separate from verified results", async () => {
    const owner = await registerUser("es-basic-owner");
    const projectId = await createProject(owner);
    const conceptId = await createConcept(owner, projectId);

    const result = await suggest(owner, conceptId);
    expect(result.status).toBe(201);
    expect(result.body.data.replay).toBe(false);
    expect(result.body.data.corrected).toBe(false);
    const { run, evaluations } = result.body.data;
    expect(run).toMatchObject({
      projectId,
      conceptId,
      createdBy: owner.id,
      promptId: "evaluations.suggestion",
      promptVersion: "1.0.0",
      modelId: "mock/balanced",
      corrected: false,
      validationStatus: "schema_validated",
    });
    expect(evaluations).toHaveLength(2);
    for (const ev of evaluations) {
      expect(ev).toMatchObject({
        projectId,
        conceptId,
        dataClassification: "ai_prediction",
        sourceModel: "mock/balanced",
        suggestionRunId: run.id,
        score: null,
        createdBy: owner.id,
      });
    }
    expect(evaluations.map((e) => e.evaluationType)).toEqual(["feasibility", "risk"]);

    // Prompt sent the concept as untrusted data and named the AI-prediction rule.
    const sent = mock.requests[0]!;
    const systemMessage = sent.messages.find((m) => m.role === "system")!.content;
    const userMessage = sent.messages.find((m) => m.role === "user")!.content;
    expect(systemMessage).toContain("NOT measurements");
    expect(userMessage).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userMessage).toContain("Foldable solar flap");
    expect(JSON.stringify(sent.raw.response_format)).toContain("questionsToValidate");
    expect(JSON.stringify(sent.raw.response_format)).not.toContain('"score"');

    // Ledger + usage records exist under the evaluation_suggestion task.
    const runRow = await admin.query(
      "select prompt_id, prompt_version, model_id, validation_status, created_by, request_group_id from public.evaluation_suggestion_runs where id = $1",
      [run.id],
    );
    expect(runRow.rows[0]).toMatchObject({
      prompt_id: "evaluations.suggestion",
      prompt_version: "1.0.0",
      model_id: "mock/balanced",
      validation_status: "schema_validated",
      created_by: owner.id,
    });
    const usage = await admin.query(
      "select feature_name, prompt_id, prompt_version, request_status from public.ai_usage_logs where user_id = $1 and request_group_id = $2 order by attempt_index",
      [owner.id, runRow.rows[0].request_group_id],
    );
    expect(usage.rows[usage.rows.length - 1]).toMatchObject({
      feature_name: "evaluation_suggestion",
      prompt_id: "evaluations.suggestion",
      prompt_version: "1.0.0",
      request_status: "success",
    });

    // Comparison endpoint keeps AI predictions in their own bucket.
    const compared = await api<{
      data: { concepts: Array<{ scoreSummary: Array<{ dataClassification: string; count: number; averageScore: number | null }> }> };
    }>(owner.jar, "GET", `/api/projects/${projectId}/evaluations/compare?conceptIds=${conceptId},${conceptId}`);
    // duplicate ids are rejected; need two concepts instead
    expect(compared.status).toBe(422);
    const conceptB = await createConcept(owner, projectId, "Second concept");
    const compared2 = await api<{
      data: { concepts: Array<{ conceptId: string; scoreSummary: Array<{ dataClassification: string; count: number; averageScore: number | null }> }> };
    }>(owner.jar, "GET", `/api/projects/${projectId}/evaluations/compare?conceptIds=${conceptId},${conceptB}`);
    expect(compared2.status).toBe(200);
    expect(compared2.body.data.concepts[0]!.scoreSummary).toEqual([
      { dataClassification: "ai_prediction", count: 2, scoredCount: 0, averageScore: null },
    ]);

    // Listing previous runs (any member).
    const viewer = await registerUser("es-basic-viewer");
    await addMember(owner, projectId, viewer.id, "viewer");
    const runs = await api<{ data: RunBody[]; meta: { total: number } }>(
      viewer.jar,
      "GET",
      `/api/concepts/${conceptId}/evaluations/suggest`,
    );
    expect(runs.status).toBe(200);
    expect(runs.body.meta.total).toBe(1);
    expect(runs.body.data[0]!.id).toBe(run.id);
  });

  it("AI prediction rows are immutable: cannot be edited, reclassified, verified, or deleted via the API or DB", async () => {
    const owner = await registerUser("es-immutable-owner");
    const projectId = await createProject(owner);
    const conceptId = await createConcept(owner, projectId);
    const result = await suggest(owner, conceptId);
    expect(result.status).toBe(201);
    const evaluationId = result.body.data.evaluations[0]!.id;

    // API: AI rows cannot be edited or deleted.
    expect((await api(owner.jar, "PATCH", `/api/evaluations/${evaluationId}`, { title: "rewritten" })).status).toBe(403);
    expect((await api(owner.jar, "DELETE", `/api/evaluations/${evaluationId}`)).status).toBe(403);

    // DB: the admin cannot change content/classification or delete one.
    await expect(
      admin.query("update public.evaluations set data_classification = 'verified_fact' where id = $1", [evaluationId]),
    ).rejects.toThrow(/AI evaluation predictions are immutable/);
    await expect(
      admin.query("update public.evaluations set content = 'tampered' where id = $1", [evaluationId]),
    ).rejects.toThrow(/AI evaluation predictions are immutable/);
    await expect(
      admin.query("delete from public.evaluations where id = $1", [evaluationId]),
    ).rejects.toThrow(/AI evaluation predictions are immutable/);

    // The run ledger is immutable too.
    const runId = result.body.data.run.id;
    await expect(
      admin.query("update public.evaluation_suggestion_runs set output = '{}'::jsonb where id = $1", [runId]),
    ).rejects.toThrow(/immutable and cannot be modified/);
    await expect(
      admin.query("delete from public.evaluation_suggestion_runs where id = $1", [runId]),
    ).rejects.toThrow(/immutable and cannot be deleted/);
  });

  it("enforces roles, headers, validation and idempotency", async () => {
    const owner = await registerUser("es-role-owner");
    const editor = await registerUser("es-role-editor");
    const viewer = await registerUser("es-role-viewer");
    const outsider = await registerUser("es-role-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    await addMember(owner, projectId, viewer.id, "viewer");
    const conceptId = await createConcept(owner, projectId);

    expect((await suggest(viewer, conceptId)).status).toBe(403);
    expect((await suggest(outsider, conceptId)).status).toBe(404);
    expect((await api(outsider.jar, "GET", `/api/concepts/${conceptId}/evaluations/suggest`)).status).toBe(404);
    expect((await suggest(owner, conceptId, { key: null })).status).toBe(422);
    expect((await suggest(owner, conceptId, { key: "short" })).status).toBe(422);
    expect((await suggest(owner, conceptId, { body: { instructions: "x".repeat(2001) } })).status).toBe(422);
    expect((await suggest(owner, conceptId, { body: { extra: true } })).status).toBe(422);
    expect((await api(owner.jar, "POST", "/api/concepts/not-a-uuid/evaluations/suggest", {}, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(422);
    expect((await api(null, "POST", `/api/concepts/${conceptId}/evaluations/suggest`, {}, { "Idempotency-Key": crypto.randomUUID() })).status).toBe(401);
    expect((await suggest(owner, crypto.randomUUID())).status).toBe(404);
    expect(mock.requests).toHaveLength(0);

    // Editor can suggest; the same key replays without a new provider call.
    const key = crypto.randomUUID();
    const first = await suggest(editor, conceptId, { key, body: { instructions: "Focus on risk" } });
    expect(first.status).toBe(201);
    expect(mock.requests).toHaveLength(1);
    const second = await suggest(editor, conceptId, { key, body: { instructions: "Focus on risk" } });
    expect(second.status).toBe(200);
    expect(second.body.data.replay).toBe(true);
    expect(second.body.data.run.id).toBe(first.body.data.run.id);
    expect(mock.requests).toHaveLength(1);

    // Same key with a different payload -> conflict.
    const conflict = await suggest(editor, conceptId, { key, body: { instructions: "Different" } });
    expect(conflict.status).toBe(409);
    expect(mock.requests).toHaveLength(1);
  });

  it("rejects invalid AI output without persisting and leaves the idempotency key retryable; persistence failure is retryable", async () => {
    const owner = await registerUser("es-fail-owner");
    const projectId = await createProject(owner);
    const conceptId = await createConcept(owner, projectId);

    mock.setHandler(() => ({ content: JSON.stringify({ suggestions: [] }) }));
    const invalid = await suggest(owner, conceptId);
    expect(invalid.status).toBe(502);
    expect((invalid.body as unknown as { error: { code: string } }).error.code).toBe("AI_INVALID_OUTPUT");
    expect(
      (await admin.query("select count(*)::int as n from public.evaluation_suggestion_runs where concept_id = $1", [conceptId])).rows[0].n,
    ).toBe(0);

    // Provider failure mapped safely.
    mock.setHandler(() => ({ status: 500, body: { error: { message: "upstream secret detail" } } }));
    const failed = await suggest(owner, conceptId);
    expect(failed.status).toBe(502);
    expect(JSON.stringify(failed.body)).not.toContain("upstream secret detail");

    // Persistence failure (RPC run insert) leaves nothing persisted and the
    // key retryable.
    mock.setHandler(() => ({ content: validEvaluationSuggestionJson() }));
    const key = crypto.randomUUID();
    const failedPersist = await withCreatedByInsertFailure(admin, "evaluation_suggestion_runs", owner.id, () =>
      suggest(owner, conceptId, { key }),
    );
    expect(failedPersist.status).toBe(500);
    expect(
      (await admin.query("select count(*)::int as n from public.evaluations where concept_id = $1", [conceptId])).rows[0].n,
    ).toBe(0);

    const retried = await suggest(owner, conceptId, { key });
    expect(retried.status).toBe(201);
    expect(retried.body.data.replay).toBe(false);
  });

  it("concurrent duplicate suggestion requests trigger one provider call and one run", async () => {
    const owner = await registerUser("es-concurrent-owner");
    const projectId = await createProject(owner);
    const conceptId = await createConcept(owner, projectId);
    const key = crypto.randomUUID();
    mock.setHandler(() => ({ content: validEvaluationSuggestionJson(), delayMs: 400 }));

    const [a, b] = await Promise.all([
      suggest(owner, conceptId, { key }),
      suggest(owner, conceptId, { key }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.every((s) => [200, 201, 409].includes(s))).toBe(true);
    expect(mock.requests).toHaveLength(1);
    expect(
      (await admin.query("select count(*)::int as n from public.evaluation_suggestion_runs where concept_id = $1", [conceptId])).rows[0].n,
    ).toBe(1);
  });
});
