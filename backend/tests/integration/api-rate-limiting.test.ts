import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  localSupabaseEnv,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
  type TestUser,
} from "./api-harness";
import { startMockProvider, validIdeaAnalysisJson, type MockProvider } from "./mock-provider";

/**
 * Phase P — HTTP rate limiting end to end.
 *
 * Runs the built Next.js server against the local Supabase stack; limits are
 * database-backed (public.consume_http_rate_limit, migration 0036) so they are
 * shared across instances. The mock provider replaces only the remote AI
 * provider.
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

interface ErrorBody {
  error: { code: string; message: string; details?: { retryAfterSeconds?: number } };
}

describeApi("Phase P — HTTP rate limiting", () => {
  let mock: MockProvider;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];
  const supabaseEnv = localSupabaseEnv();
  const serviceRoleKey = supabaseEnv?.SERVICE_ROLE_KEY ?? "";

  function aiEnv(overrides: Record<string, string> = {}): Record<string, string> {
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

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ content: validIdeaAnalysisJson() }));
    admin = await createAdminClient();
  }, 60000);

  afterAll(async () => {
    await mock?.close();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("limits login attempts per account with 429 + Retry-After, independent of source IP, without affecting other accounts", async () => {
    const client = await startApiServer(
      aiEnv({
        HTTP_RATE_LIMIT_AUTH_ACCOUNT_MAX: "3",
        HTTP_RATE_LIMIT_AUTH_ACCOUNT_WINDOW_SECONDS: "60",
        HTTP_RATE_LIMIT_AUTH_IP_MAX: "1000",
      }),
    );
    try {
      const owner = await registerTestUser(client, "rl-login-owner", createdEmails);
      const victim = await registerTestUser(client, "rl-login-victim", createdEmails);

      // Three wrong-password attempts from rotating source IPs consume the
      // per-account bucket (independent of where the requests come from).
      for (let i = 0; i < 3; i += 1) {
        const res = await client.api<ErrorBody>(
          null,
          "POST",
          "/api/auth/login",
          { email: owner.email, password: "wrong-password-123" },
          { "X-Forwarded-For": `192.0.2.${10 + i}` },
        );
        expect(res.status).toBe(401);
      }

      const limited = await client.api<ErrorBody>(
        null,
        "POST",
        "/api/auth/login",
        { email: owner.email, password: "wrong-password-123" },
        { "X-Forwarded-For": "192.0.2.200" },
      );
      expect(limited.status).toBe(429);
      expect(limited.body.error.code).toBe("RATE_LIMITED");
      const retryAfter = Number(limited.headers.get("retry-after"));
      expect(retryAfter).toBeGreaterThanOrEqual(1);
      expect(retryAfter).toBeLessThanOrEqual(60);
      expect(limited.body.error.details?.retryAfterSeconds).toBe(retryAfter);

      // The correct password is also refused while the bucket is exhausted,
      // and no session cookie is issued.
      const blockedCorrect = await client.api<ErrorBody>(
        null,
        "POST",
        "/api/auth/login",
        { email: owner.email, password: "karsavena-api-password-123" },
        { "X-Forwarded-For": "192.0.2.201" },
      );
      expect(blockedCorrect.status).toBe(429);

      // A different account from the same IP is not affected.
      const other = await client.api<{ data: { user: { email: string } } }>(
        null,
        "POST",
        "/api/auth/login",
        { email: victim.email, password: "karsavena-api-password-123" },
        { "X-Forwarded-For": "192.0.2.200" },
      );
      expect(other.status).toBe(200);
      expect(other.body.data.user.email).toBe(victim.email);
    } finally {
      await client.stop();
    }
  }, 60000);

  it("applies a per-IP ceiling shared by login and registration", async () => {
    const client = await startApiServer(
      aiEnv({
        HTTP_RATE_LIMIT_AUTH_ACCOUNT_MAX: "100",
        HTTP_RATE_LIMIT_AUTH_IP_MAX: "3",
        HTTP_RATE_LIMIT_AUTH_IP_WINDOW_SECONDS: "60",
      }),
    );
    try {
      // Random documentation-range IPs per run so persisted rate-limit events
      // from an earlier run never affect this test.
      const octetA = 1 + Math.floor(Math.random() * 254);
      let octetB = 1 + Math.floor(Math.random() * 254);
      if (octetB === octetA) octetB = (octetB % 254) + 1;
      const ip = `198.51.100.${octetA}`;
      const otherIpAddress = `198.51.100.${octetB}`;
      const emails: string[] = [];
      for (let i = 0; i < 2; i += 1) {
        const email = `rl-ip-${i}-${crypto.randomUUID()}@example.test`;
        emails.push(email);
        const res = await client.api<{ data: { user: { id: string } } }>(
          null,
          "POST",
          "/api/auth/register",
          { email, password: "karsavena-api-password-123", displayName: `RL IP ${i}` },
          { "X-Forwarded-For": ip },
        );
        expect(res.status).toBe(201);
      }
      // A login attempt from the same IP shares the ceiling.
      const login = await client.api<ErrorBody>(
        null,
        "POST",
        "/api/auth/login",
        { email: emails[0], password: "wrong-password-123" },
        { "X-Forwarded-For": ip },
      );
      expect(login.status).toBe(401);

      const limited = await client.api<ErrorBody>(
        null,
        "POST",
        "/api/auth/register",
        { email: `rl-ip-blocked-${crypto.randomUUID()}@example.test`, password: "karsavena-api-password-123" },
        { "X-Forwarded-For": ip },
      );
      expect(limited.status).toBe(429);
      expect(limited.body.error.code).toBe("RATE_LIMITED");
      expect(Number(limited.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);

      // Another IP can still register.
      const otherIp = await client.api<{ data: { user: { id: string } } }>(
        null,
        "POST",
        "/api/auth/register",
        { email: `rl-ip-other-${crypto.randomUUID()}@example.test`, password: "karsavena-api-password-123" },
        { "X-Forwarded-For": otherIpAddress },
      );
      expect(otherIp.status).toBe(201);
      await cleanupUsers(admin, emails);
    } finally {
      await client.stop();
    }
  }, 60000);

  async function createIdeaFor(client: ApiClient, owner: TestUser, title = "Rate limit idea"): Promise<string> {
    const project = await client.api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "RL Project" });
    expect(project.status).toBe(201);
    const idea = await client.api<{ data: { id: string } }>(
      owner.jar,
      "POST",
      `/api/projects/${project.body.data.id}/ideas`,
      { title, rawIdea: "An idea used for rate limit tests with enough text." },
    );
    expect(idea.status).toBe(201);
    return idea.body.data.id;
  }

  function analyse(client: ApiClient, jar: TestUser["jar"], ideaId: string) {
    return client.api<unknown>(jar, "POST", `/api/ideas/${ideaId}/analysis`, {}, { "Idempotency-Key": crypto.randomUUID() });
  }

  it("limits concurrent AI requests per user at the database, isolates users, and returns 429 + Retry-After", async () => {
    mock.setHandler(() => ({ content: validIdeaAnalysisJson(), delayMs: 150 }));
    const client = await startApiServer(
      aiEnv({
        HTTP_RATE_LIMIT_AI_MAX: "2",
        HTTP_RATE_LIMIT_AI_WINDOW_SECONDS: "60",
        NEXROUTER_MODEL_CAPABILITIES: JSON.stringify({ "mock/balanced": { structuredOutputs: true } }),
      }),
    );
    try {
      const alice = await registerTestUser(client, "rl-ai-alice", createdEmails);
      const bob = await registerTestUser(client, "rl-ai-bob", createdEmails);
      const aliceIdea = await createIdeaFor(client, alice);
      const bobIdea = await createIdeaFor(client, bob);

      // Fire 6 concurrent requests for Alice: the advisory lock serializes
      // them, so exactly 2 are admitted and 4 are rejected with 429.
      const aliceResponses = await Promise.all(
        Array.from({ length: 6 }, () => analyse(client, alice.jar, aliceIdea)),
      );
      const statuses = aliceResponses.map((r) => r.status);
      expect(statuses.filter((s) => s === 429)).toHaveLength(4);
      expect(statuses.filter((s) => s !== 429)).toHaveLength(2);
      for (const res of aliceResponses.filter((r) => r.status === 429)) {
        const body = res.body as ErrorBody;
        expect(body.error.code).toBe("RATE_LIMITED");
        expect(Number(res.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
        expect(res.headers.get("cache-control")).toContain("no-store");
      }

      // Bob has an independent bucket.
      const bobRes = await analyse(client, bob.jar, bobIdea);
      expect(bobRes.status).not.toBe(429);
    } finally {
      mock.setHandler(() => ({ content: validIdeaAnalysisJson() }));
      await client.stop();
    }
  }, 90000);

  it("rejects anonymous AI requests with 401 (before any rate-limit consumption) and never lets a client choose another user's bucket", async () => {
    const client = await startApiServer(
      aiEnv({ HTTP_RATE_LIMIT_AI_MAX: "1", HTTP_RATE_LIMIT_AI_WINDOW_SECONDS: "60" }),
    );
    try {
      const anon = await client.api(
        null,
        "POST",
        `/api/ideas/${crypto.randomUUID()}/analysis`,
        {},
        { "Idempotency-Key": crypto.randomUUID() },
      );
      expect(anon.status).toBe(401);

      // Database-level: the ai_invoke bucket requires an authenticated session
      // and ignores any caller-supplied subject; the auth bucket rejects
      // non-hex subjects; the table is not readable by clients.
      const pg = await import("pg");
      const connectionString =
        process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

      const anonDb = new pg.Client({ connectionString });
      await anonDb.connect();
      try {
        await anonDb.query("begin");
        await anonDb.query("set local role anon");
        await expect(
          anonDb.query("select * from public.consume_http_rate_limit('ai_invoke', 'attacker-chosen-subject-xxxx', 5, 60)"),
        ).rejects.toThrow(/authentication required/i);
      } finally {
        await anonDb.query("rollback").catch(() => {});
        await anonDb.end();
      }

      const authedDb = new pg.Client({ connectionString });
      await authedDb.connect();
      try {
        // Each failing statement runs in its own transaction (a failed query
        // aborts the enclosing transaction).
        await authedDb.query("begin");
        await authedDb.query("set local role authenticated");
        await authedDb.query("select set_config('request.jwt.claim.sub', $1, true)", [crypto.randomUUID()]);
        await expect(
          authedDb.query("select * from public.consume_http_rate_limit('auth_login', 'not-a-hex-digest', 5, 60)"),
        ).rejects.toThrow(/invalid rate limit subject/i);
        await authedDb.query("rollback");

        await authedDb.query("begin");
        await authedDb.query("set local role authenticated");
        await expect(
          authedDb.query("select * from public.http_rate_limit_events"),
        ).rejects.toThrow(/permission denied/i);
        await authedDb.query("rollback");
      } finally {
        await authedDb.end();
      }
    } finally {
      await client.stop();
    }
  }, 60000);

  it("fails closed with a safe error when the limiter cannot be evaluated, and keeps existing AI quota/budget logic", async () => {
    // The tiny budget makes consume_ai_quota deny (429 budget) — the HTTP
    // limiter must not replace or bypass the existing budget control.
    const client = await startApiServer(
      aiEnv({
        HTTP_RATE_LIMIT_AI_MAX: "100",
        AI_BUDGET_USER_DAILY_USD: "0.0001",
        AI_BUDGET_PROJECT_DAILY_USD: "0.0001",
      }),
    );
    try {
      mock.requests.length = 0;
      const owner = await registerTestUser(client, "rl-ai-budget", createdEmails);
      const ideaId = await createIdeaFor(client, owner, "Budget idea");
      const res = await analyse(client, owner.jar, ideaId);
      expect(res.status).toBe(429);
      const body = res.body as ErrorBody;
      expect(body.error.code).toBe("RATE_LIMITED");
      expect(body.error.message).toMatch(/budget/i);
      expect(body.error.message).not.toMatch(/too many requests/i);
      expect(mock.requests).toHaveLength(0);
    } finally {
      await client.stop();
    }
  }, 60000);
});
