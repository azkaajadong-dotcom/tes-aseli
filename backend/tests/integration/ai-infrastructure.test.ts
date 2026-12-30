import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { randomUUID } from "node:crypto";

/**
 * Integration tests for Phase 4A database infrastructure:
 * - ai_quota_reservations + consume_ai_quota / complete_ai_quota (atomic,
 *   serialized, concurrency-safe)
 * - ai_usage_logs INSERT RLS (caller may only log for themselves and their
 *   projects) and unchanged SELECT isolation
 * - ai_usage_logs extended columns
 *
 * Optional mode: skips when no DB is reachable.
 * Required mode (KARSAVENA_REQUIRE_DB=1): fails when the DB is unreachable.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

if (REQUIRE_DB && !process.env.TEST_DATABASE_URL) {
  throw new Error(
    "KARSAVENA_REQUIRE_DB=1 but TEST_DATABASE_URL is not set. Point TEST_DATABASE_URL at a migrated database.",
  );
}

async function canConnect(): Promise<boolean> {
  const client = new Client({ connectionString: TEST_DATABASE_URL, connectionTimeoutMillis: 1500 });
  try {
    await client.connect();
    await client.query("select 1");
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

const dbAvailable = await canConnect();

if (REQUIRE_DB && !dbAvailable) {
  throw new Error(
    'KARSAVENA_REQUIRE_DB=1 but could not connect to TEST_DATABASE_URL. Run "pnpm db:start && pnpm db:reset".',
  );
}

/**
 * Migration 0041 adds the multi-account ledger columns. When the local test
 * database has not been reset with that migration yet, the multi-account
 * integration tests are explicitly skipped (never silently passed). In
 * required-DB mode their absence is a hard failure.
 */
async function hasMultiAccountLedgerColumns(): Promise<boolean> {
  if (!dbAvailable) return false;
  const client = new Client({ connectionString: TEST_DATABASE_URL, connectionTimeoutMillis: 1500 });
  try {
    await client.connect();
    const result = await client.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'ai_usage_logs' and column_name in ('provider_account_id', 'account_failover_used', 'account_failover_from')",
    );
    return result.rows.length === 3;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

const multiAccountLedgerReady = await hasMultiAccountLedgerColumns();

if (REQUIRE_DB && !multiAccountLedgerReady) {
  throw new Error(
    "KARSAVENA_REQUIRE_DB=1 but migration 0041 (multi-account ledger columns) has not been applied to TEST_DATABASE_URL.",
  );
}

if (dbAvailable && !multiAccountLedgerReady && !REQUIRE_DB) {
  console.warn(
    "[ai-infra] NOT RUN: multi-account ledger tests skipped — migration 0041 is not applied to TEST_DATABASE_URL.",
  );
}

const describeDb = REQUIRE_DB ? describe : describe.skipIf(!dbAvailable);
const describeMultiAccount = describe.skipIf(!dbAvailable || !multiAccountLedgerReady);

describeDb("AI infrastructure database behavior (Phase 4A)", () => {
  const admin = new Client({ connectionString: TEST_DATABASE_URL });
  const userId = randomUUID();
  const otherUserId = randomUUID();
  const projectId = randomUUID();
  const otherProjectId = randomUUID();

  async function asUser<T extends Record<string, unknown>>(
    uid: string,
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    try {
      await client.query("begin");
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
      const result = await client.query<T>(sql, params);
      await client.query("commit");
      return result.rows;
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    } finally {
      await client.end();
    }
  }

  beforeAll(async () => {
    await admin.connect();
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb), ($4, $5, $6::jsonb)",
      [
        userId, "ai-u1@test.local", JSON.stringify({ display_name: "AI U1" }),
        otherUserId, "ai-u2@test.local", JSON.stringify({ display_name: "AI U2" }),
      ],
    );
    await asUser(userId, "insert into public.projects (id, owner_id, name) values ($1, $2, 'AI P1')", [projectId, userId]);
    await asUser(otherUserId, "insert into public.projects (id, owner_id, name) values ($1, $2, 'AI P2')", [otherProjectId, otherUserId]);
  });

  afterAll(async () => {
    await admin.query("delete from auth.users where id = any($1::uuid[])", [[userId, otherUserId]]);
    await admin.end();
  });

  it("consume_ai_quota allows a request and records an in-flight reservation", async () => {
    const rows = await asUser<{ allowed: boolean; reason: string | null; reservation_id: string | null }>(
      userId,
      "select * from public.consume_ai_quota($1, $2, 'idea_analysis', 5, 10, 2, 300)",
      [userId, projectId],
    );
    expect(rows[0]?.allowed).toBe(true);
    expect(rows[0]?.reservation_id).toBeTruthy();
    expect(rows[0]?.reason).toBeNull();

    const reservationId = rows[0]!.reservation_id!;
    await asUser(userId, "select public.complete_ai_quota($1, 'completed')", [reservationId]);

    const status = await admin.query("select status from public.ai_quota_reservations where id = $1", [reservationId]);
    expect(status.rows[0]?.status).toBe("completed");
  });

  it("enforces the per-user daily limit", async () => {
    // Use a dedicated fresh user to avoid interference.
    const u = randomUUID();
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}'::jsonb)",
      [u, `quota-limit-${u}@test.local`],
    );
    try {
      const first = await asUser<{ allowed: boolean; reason: string | null }>(
        u, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 2, 10, 5, 300)", [u],
      );
      const second = await asUser<{ allowed: boolean }>(
        u, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 2, 10, 5, 300)", [u],
      );
      const third = await asUser<{ allowed: boolean; reason: string | null }>(
        u, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 2, 10, 5, 300)", [u],
      );
      expect(first[0]?.allowed).toBe(true);
      expect(second[0]?.allowed).toBe(true);
      expect(third[0]?.allowed).toBe(false);
      expect(third[0]?.reason).toBe("user_daily_limit");
    } finally {
      await admin.query("delete from auth.users where id = $1", [u]);
    }
  });

  it("enforces the per-project daily limit", async () => {
    const u = randomUUID();
    const p = randomUUID();
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}'::jsonb)",
      [u, `quota-proj-${u}@test.local`],
    );
    try {
      await asUser(u, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Quota Proj')", [p, u]);
      await asUser(u, "select * from public.consume_ai_quota($1, $2, 'idea_analysis', 100, 1, 5, 300)", [u, p]);
      const second = await asUser<{ allowed: boolean; reason: string | null }>(
        u, "select * from public.consume_ai_quota($1, $2, 'idea_analysis', 100, 1, 5, 300)", [u, p],
      );
      expect(second[0]?.allowed).toBe(false);
      expect(second[0]?.reason).toBe("project_daily_limit");
    } finally {
      await admin.query("delete from auth.users where id = $1", [u]);
    }
  });

  it("enforces the concurrent in-flight limit and frees the slot on completion", async () => {
    const u = randomUUID();
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}'::jsonb)",
      [u, `quota-conc-${u}@test.local`],
    );
    try {
      const r1 = await asUser<{ allowed: boolean; reservation_id: string | null }>(
        u, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 1, 300)", [u],
      );
      const r2 = await asUser<{ allowed: boolean; reason: string | null }>(
        u, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 1, 300)", [u],
      );
      expect(r1[0]?.allowed).toBe(true);
      expect(r2[0]?.allowed).toBe(false);
      expect(r2[0]?.reason).toBe("concurrent_limit");

      await asUser(u, "select public.complete_ai_quota($1, 'completed')", [r1[0]!.reservation_id!]);
      const r3 = await asUser<{ allowed: boolean }>(
        u, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 1, 300)", [u],
      );
      expect(r3[0]?.allowed).toBe(true);
    } finally {
      await admin.query("delete from auth.users where id = $1", [u]);
    }
  });

  it("rejects a quota request for another user or a project the caller does not belong to", async () => {
    await expect(
      asUser(userId, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 5, 5, 5, 300)", [otherUserId]),
    ).rejects.toThrow(/must match the authenticated user/);

    await expect(
      asUser(userId, "select * from public.consume_ai_quota($1, $2, 'idea_analysis', 5, 5, 5, 300)", [userId, otherProjectId]),
    ).rejects.toThrow(/not available to this user/);
  });

  it("serializes concurrent quota consumption so limits are never exceeded", async () => {
    const u = randomUUID();
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}'::jsonb)",
      [u, `quota-race-${u}@test.local`],
    );
    try {
      // Fire 6 concurrent requests against a user-daily limit of 3.
      const attempts = Array.from({ length: 6 }, () =>
        asUser<{ allowed: boolean }>(
          u, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 3, 100, 100, 300)", [u],
        ),
      );
      const results = await Promise.all(attempts);
      const allowed = results.filter((r) => r[0]?.allowed === true).length;
      expect(allowed).toBe(3);
    } finally {
      await admin.query("delete from auth.users where id = $1", [u]);
    }
  });

  it("prevents an authenticated client from fabricating usage logs via the Data API", async () => {
    // Migration 0015 removed the INSERT policy and revoked INSERT from
    // authenticated, so even a self-attributed row is rejected.
    await expect(
      asUser(
        userId,
        "insert into public.ai_usage_logs (user_id, project_id, feature_name, model_id, request_status, prompt_id, prompt_version, task_tier) values ($1, $2, 'idea_analysis', 'forged-model', 'success', 'idea.analysis', '1.0.0', 'balanced')",
        [userId, projectId],
      ),
    ).rejects.toThrow(/row-level security|permission denied/i);

    // Attribution to another user or another project is rejected too.
    await expect(
      asUser(
        userId,
        "insert into public.ai_usage_logs (user_id, project_id, feature_name, model_id, request_status) values ($1, $2, 'idea_analysis', 'm', 'success')",
        [otherUserId, projectId],
      ),
    ).rejects.toThrow(/row-level security|permission denied/i);
    await expect(
      asUser(
        userId,
        "insert into public.ai_usage_logs (user_id, project_id, feature_name, model_id, request_status) values ($1, $2, 'idea_analysis', 'm', 'success')",
        [userId, otherProjectId],
      ),
    ).rejects.toThrow(/row-level security|permission denied/i);

    // A privileged server-side insert (service_role) still works.
    const trustedId = randomUUID();
    await admin.query(
      "insert into public.ai_usage_logs (id, user_id, project_id, feature_name, model_id, request_status, request_group_id, attempt_index) values ($1, $2, $3, 'idea_analysis', 'trusted-model', 'success', $4, 0)",
      [trustedId, userId, projectId, randomUUID()],
    );
    const own = await asUser<{ id: string }>(userId, "select id from public.ai_usage_logs where id = $1", [trustedId]);
    expect(own).toHaveLength(1);
    const hidden = await asUser<{ id: string }>(otherUserId, "select id from public.ai_usage_logs where id = $1", [trustedId]);
    expect(hidden).toHaveLength(0);
    await admin.query("delete from public.ai_usage_logs where id = $1", [trustedId]);
  });

  it("keeps ai_usage_logs unmodifiable by authenticated users (no update/delete policy)", async () => {
    const own = randomUUID();
    await admin.query(
      "insert into public.ai_usage_logs (id, user_id, project_id, feature_name, model_id, request_status) values ($1, $2, $3, 'idea_analysis', 'm', 'success')",
      [own, userId, projectId],
    );
    // Migration 0015 revoked UPDATE/DELETE from authenticated, so tampering
    // is rejected outright (not merely filtered to zero rows).
    await expect(
      asUser(userId, "update public.ai_usage_logs set feature_name = 'tampered' where id = $1 returning id", [own]),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asUser(userId, "delete from public.ai_usage_logs where id = $1 returning id", [own]),
    ).rejects.toThrow(/permission denied/i);
    const intact = await admin.query("select feature_name from public.ai_usage_logs where id = $1", [own]);
    expect(intact.rows[0]?.feature_name).toBe("idea_analysis");
    await admin.query("delete from public.ai_usage_logs where id = $1", [own]);
  });

  // -------------------------------------------------------------------------
  // Phase 4A.5: project-level concurrency, reservation lifecycle, idempotency
  // -------------------------------------------------------------------------

  async function makeUser(label: string): Promise<string> {
    const id = randomUUID();
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}'::jsonb)",
      [id, `${label}-${id}@test.local`],
    );
    return id;
  }

  it("serializes project quota across DIFFERENT users in the same project", async () => {
    const owner = await makeUser("proj-race-owner");
    // Sequential: a single pg Client cannot run queries concurrently.
    const members: string[] = [];
    for (let i = 0; i < 4; i += 1) members.push(await makeUser(`proj-race-m${i}`));
    const project = randomUUID();
    const users = [owner, ...members];
    try {
      await asUser(owner, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Race Proj')", [project, owner]);
      for (const m of members) {
        await asUser(owner, "insert into public.project_members (project_id, user_id, role) values ($1, $2, 'editor')", [project, m]);
      }
      // 5 users (owner + 4 members) each try to reserve; project daily limit is 2.
      const results = await Promise.all(
        users.map((u) =>
          asUser<{ allowed: boolean; reason: string | null }>(
            u,
            "select * from public.consume_ai_quota($1, $2, 'idea_analysis', 100, 2, 100, 300)",
            [u, project],
          ),
        ),
      );
      const allowed = results.filter((r) => r[0]?.allowed === true).length;
      const denied = results.filter((r) => r[0]?.allowed === false);
      expect(allowed).toBe(2);
      expect(denied.every((r) => r[0]?.reason === "project_daily_limit")).toBe(true);
    } finally {
      await admin.query("delete from auth.users where id = any($1::uuid[])", [users]);
    }
  });

  it("does not deadlock when the same project and user are locked concurrently", async () => {
    const owner = await makeUser("deadlock-owner");
    const project = randomUUID();
    try {
      await asUser(owner, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Deadlock Proj')", [project, owner]);
      const results = await Promise.all(
        Array.from({ length: 10 }, () =>
          asUser<{ allowed: boolean }>(
            owner,
            "select * from public.consume_ai_quota($1, $2, 'idea_analysis', 100, 100, 100, 300)",
            [owner, project],
          ),
        ),
      );
      expect(results.every((r) => r[0]?.allowed === true)).toBe(true);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("complete_ai_quota only transitions in_flight rows owned by the caller and cannot double-complete", async () => {
    const owner = await makeUser("complete-owner");
    const other = await makeUser("complete-other");
    try {
      const r = await asUser<{ allowed: boolean; reservation_id: string }>(
        owner, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 100, 300)", [owner],
      );
      const reservationId = r[0]!.reservation_id;

      // Another user cannot complete this reservation (0 rows updated).
      const byOther = await asUser<{ complete_ai_quota: boolean }>(
        other, "select public.complete_ai_quota($1, 'completed')", [reservationId],
      );
      expect(byOther[0]?.complete_ai_quota).toBe(false);

      const first = await asUser<{ complete_ai_quota: boolean }>(
        owner, "select public.complete_ai_quota($1, 'completed')", [reservationId],
      );
      expect(first[0]?.complete_ai_quota).toBe(true);

      // Second completion is a no-op (already completed).
      const second = await asUser<{ complete_ai_quota: boolean }>(
        owner, "select public.complete_ai_quota($1, 'failed')", [reservationId],
      );
      expect(second[0]?.complete_ai_quota).toBe(false);

      const status = await admin.query("select status from public.ai_quota_reservations where id = $1", [reservationId]);
      expect(status.rows[0]?.status).toBe("completed");
    } finally {
      await admin.query("delete from auth.users where id = any($1::uuid[])", [[owner, other]]);
    }
  });

  it("uses the server-supplied lease so a long-but-active request keeps its concurrency slot", async () => {
    const owner = await makeUser("lease-owner");
    try {
      // Lease of 10 minutes must outlive a 60s timeout + retries (deadline 180s + margin).
      const r = await asUser<{ allowed: boolean; reservation_id: string }>(
        owner, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 1, 600)", [owner],
      );
      expect(r[0]?.allowed).toBe(true);
      const expiry = await admin.query(
        "select expires_at > now() + interval '9 minutes' as far_future from public.ai_quota_reservations where id = $1",
        [r[0]!.reservation_id],
      );
      expect(expiry.rows[0]?.far_future).toBe(true);

      // A second concurrent request is rejected while the first is in flight.
      const second = await asUser<{ allowed: boolean; reason: string }>(
        owner, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 1, 600)", [owner],
      );
      expect(second[0]?.allowed).toBe(false);
      expect(second[0]?.reason).toBe("concurrent_limit");

      // After completion the slot is free again.
      await asUser(owner, "select public.complete_ai_quota($1, 'completed')", [r[0]!.reservation_id]);
      const third = await asUser<{ allowed: boolean }>(
        owner, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 1, 600)", [owner],
      );
      expect(third[0]?.allowed).toBe(true);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("an expired reservation no longer blocks the concurrency slot (crash recovery)", async () => {
    const owner = await makeUser("expiry-owner");
    try {
      const r = await asUser<{ allowed: boolean; reservation_id: string }>(
        owner, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 1, 1)", [owner],
      );
      expect(r[0]?.allowed).toBe(true);
      // Simulate the process dying: the reservation expires after 1 second.
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const next = await asUser<{ allowed: boolean }>(
        owner, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 1, 300)", [owner],
      );
      expect(next[0]?.allowed).toBe(true);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("rejects invalid lease values", async () => {
    const owner = await makeUser("badlease-owner");
    try {
      const r = await asUser<{ allowed: boolean; reason: string }>(
        owner, "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 1, 0)", [owner],
      );
      expect(r[0]?.allowed).toBe(false);
      expect(r[0]?.reason).toBe("invalid_limit");
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("idempotency: started → in_progress → completed; conflict on different payload; retry after failure", async () => {
    const owner = await makeUser("idem-owner");
    const project = randomUUID();
    try {
      await asUser(owner, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Idem Proj')", [project, owner]);
      const hashA = "a".repeat(64);
      const hashB = "b".repeat(64);

      const first = await asUser<{ state: string; record_id: string; response: unknown }>(
        owner, "select * from public.begin_ai_idempotency($1, $2, 'scope', 'key-1', $3, 300)", [owner, project, hashA],
      );
      expect(first[0]?.state).toBe("started");
      const recordId = first[0]!.record_id;

      // In progress: same payload returns in_progress.
      const second = await asUser<{ state: string }>(
        owner, "select * from public.begin_ai_idempotency($1, $2, 'scope', 'key-1', $3, 300)", [owner, project, hashA],
      );
      expect(second[0]?.state).toBe("in_progress");

      // Different payload with same key -> conflict.
      const conflict = await asUser<{ state: string }>(
        owner, "select * from public.begin_ai_idempotency($1, $2, 'scope', 'key-1', $3, 300)", [owner, project, hashB],
      );
      expect(conflict[0]?.state).toBe("conflict");

      // Finish as completed with a response.
      const finished = await asUser<{ finish_ai_idempotency: boolean }>(
        owner, "select public.finish_ai_idempotency($1, 'completed', $2::jsonb, null, 3600)", [recordId, JSON.stringify({ ok: true })],
      );
      expect(finished[0]?.finish_ai_idempotency).toBe(true);

      // Replay returns completed + stored response.
      const replay = await asUser<{ state: string; response: unknown }>(
        owner, "select * from public.begin_ai_idempotency($1, $2, 'scope', 'key-1', $3, 300)", [owner, project, hashA],
      );
      expect(replay[0]?.state).toBe("completed");
      expect(replay[0]?.response).toEqual({ ok: true });

      // Another user cannot see or reuse the same key (scoped by user).
      const other = await makeUser("idem-other");
      const otherBegin = await asUser<{ state: string }>(
        other, "select * from public.begin_ai_idempotency($1, null, 'scope', 'key-1', $2, 300)", [other, hashA],
      );
      expect(otherBegin[0]?.state).toBe("started");
      await admin.query("delete from auth.users where id = $1", [other]);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("idempotency: concurrent duplicate submissions produce exactly one started state", async () => {
    const owner = await makeUser("idem-race-owner");
    const project = randomUUID();
    try {
      await asUser(owner, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Idem Race')", [project, owner]);
      const hash = "c".repeat(64);
      const attempts = Array.from({ length: 8 }, () =>
        asUser<{ state: string }>(
          owner, "select * from public.begin_ai_idempotency($1, $2, 'scope', 'race-key', $3, 300)", [owner, project, hash],
        ),
      );
      const results = await Promise.all(attempts);
      const states = results.map((r) => r[0]?.state);
      expect(states.filter((s) => s === "started")).toHaveLength(1);
      expect(states.filter((s) => s === "in_progress")).toHaveLength(7);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("idempotency: a failed request with the same payload can be retried", async () => {
    const owner = await makeUser("idem-retry-owner");
    try {
      const hash = "d".repeat(64);
      const first = await asUser<{ state: string; record_id: string }>(
        owner, "select * from public.begin_ai_idempotency($1, null, 'scope', 'retry-key', $2, 300)", [owner, hash],
      );
      expect(first[0]?.state).toBe("started");
      await asUser(owner, "select public.finish_ai_idempotency($1, 'failed', null, 'AI_UNAVAILABLE', 3600)", [first[0]!.record_id]);

      const retry = await asUser<{ state: string }>(
        owner, "select * from public.begin_ai_idempotency($1, null, 'scope', 'retry-key', $2, 300)", [owner, hash],
      );
      expect(retry[0]?.state).toBe("started");
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("idempotency: authenticated clients cannot read or write the table directly", async () => {
    const owner = await makeUser("idem-rls-owner");
    try {
      const own = await asUser<{ count: string }>(owner, "select count(*)::text as count from public.ai_idempotency_keys");
      expect(own[0]?.count).toBe("0");
      await expect(
        asUser(owner, "insert into public.ai_idempotency_keys (user_id, scope, idempotency_key, request_hash, expires_at) values ($1, 's', 'k', $2, now() + interval '1 hour')", [owner, "e".repeat(64)]),
      ).rejects.toThrow(/row-level security|permission denied/i);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  // -------------------------------------------------------------------------
  // Phase 4A.6: monetary budget enforcement & durable attempt lifecycle
  // -------------------------------------------------------------------------

  it("enforces the per-user estimated-cost budget and settles to the actual cost", async () => {
    const owner = await makeUser("budget-user-owner");
    try {
      // User budget = 0.10 USD; reserve 0.04 twice -> both allowed (0.08);
      // a third reservation of 0.03 would exceed 0.10 -> denied.
      const r1 = await asUser<{ allowed: boolean; reservation_id: string }>(
        owner,
        "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 100, 300, 0.04, 0.10, 100)",
        [owner],
      );
      expect(r1[0]?.allowed).toBe(true);
      const r2 = await asUser<{ allowed: boolean }>(
        owner,
        "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 100, 300, 0.04, 0.10, 100)",
        [owner],
      );
      expect(r2[0]?.allowed).toBe(true);
      const r3 = await asUser<{ allowed: boolean; reason: string }>(
        owner,
        "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 100, 300, 0.03, 0.10, 100)",
        [owner],
      );
      expect(r3[0]?.allowed).toBe(false);
      expect(r3[0]?.reason).toBe("user_budget_exceeded");

      // Settle the first reservation down to 0.01 -> frees budget for another request.
      const settled = await asUser<{ complete_ai_quota: boolean }>(
        owner,
        "select public.complete_ai_quota($1, 'completed', 0.01)",
        [r1[0]!.reservation_id],
      );
      expect(settled[0]?.complete_ai_quota).toBe(true);
      const r4 = await asUser<{ allowed: boolean }>(
        owner,
        "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 100, 300, 0.04, 0.10, 100)",
        [owner],
      );
      // 0.01 settled + 0.04 reserved (still in flight) + 0.04 = 0.09 <= 0.10 -> allowed.
      expect(r4[0]?.allowed).toBe(true);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("enforces the per-project estimated-cost budget across different users", async () => {
    const owner = await makeUser("budget-proj-owner");
    const member = await makeUser("budget-proj-member");
    const project = randomUUID();
    try {
      await asUser(owner, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Budget Proj')", [project, owner]);
      await asUser(owner, "insert into public.project_members (project_id, user_id, role) values ($1, $2, 'editor')", [project, member]);
      // Project budget = 0.05; owner reserves 0.04, member tries 0.04 -> denied.
      const a = await asUser<{ allowed: boolean }>(
        owner,
        "select * from public.consume_ai_quota($1, $2, 'idea_analysis', 100, 100, 100, 300, 0.04, 100, 0.05)",
        [owner, project],
      );
      expect(a[0]?.allowed).toBe(true);
      const b = await asUser<{ allowed: boolean; reason: string }>(
        member,
        "select * from public.consume_ai_quota($1, $2, 'idea_analysis', 100, 100, 100, 300, 0.04, 100, 0.05)",
        [member, project],
      );
      expect(b[0]?.allowed).toBe(false);
      expect(b[0]?.reason).toBe("project_budget_exceeded");
    } finally {
      await admin.query("delete from auth.users where id = any($1::uuid[])", [[owner, member]]);
    }
  });

  it("serializes concurrent monetary reservations so the budget is never exceeded", async () => {
    const owner = await makeUser("budget-race-owner");
    try {
      // Budget 0.10; 6 concurrent reservations of 0.04 -> exactly 2 allowed.
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          asUser<{ allowed: boolean }>(
            owner,
            "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 100, 300, 0.04, 0.10, 100)",
            [owner],
          ),
        ),
      );
      expect(results.filter((r) => r[0]?.allowed === true).length).toBe(2);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("keeps an unsettled (null settled cost) reservation counted at its reserved amount", async () => {
    const owner = await makeUser("budget-null-owner");
    try {
      const r = await asUser<{ allowed: boolean; reservation_id: string }>(
        owner,
        "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 100, 300, 0.08, 0.10, 100)",
        [owner],
      );
      expect(r[0]?.allowed).toBe(true);
      // Complete WITHOUT a settled cost -> reserved amount stays counted.
      await asUser(owner, "select public.complete_ai_quota($1, 'failed', null)", [r[0]!.reservation_id]);
      const next = await asUser<{ allowed: boolean; reason: string }>(
        owner,
        "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 100, 300, 0.05, 0.10, 100)",
        [owner],
      );
      expect(next[0]?.allowed).toBe(false);
      expect(next[0]?.reason).toBe("user_budget_exceeded");
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("rejects negative reserved or settled costs", async () => {
    const owner = await makeUser("budget-neg-owner");
    try {
      const r = await asUser<{ allowed: boolean; reason: string }>(
        owner,
        "select * from public.consume_ai_quota($1, null, 'idea_analysis', 100, 100, 100, 300, -1, 0.10, 0.10)",
        [owner],
      );
      expect(r[0]?.allowed).toBe(false);
      expect(r[0]?.reason).toBe("invalid_limit");
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("attempt lifecycle: a started ai_usage_logs row can be finalized once; duplicate finalization is rejected", async () => {
    const owner = await makeUser("lifecycle-owner");
    const group = randomUUID();
    try {
      const started = await admin.query<{ id: string }>(
        "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, feature_name, model_id, request_status) values ($1, 0, $2, 'idea_analysis', 'vendor/m', 'started') returning id",
        [group, owner],
      );
      const id = started.rows[0]!.id;

      // Finalize: started -> success.
      const finalized = await admin.query(
        "update public.ai_usage_logs set request_status = 'success', input_tokens = 10, output_tokens = 5, total_tokens = 15, finished_at = now(), estimated_cost = 0.0001 where id = $1 and request_status = 'started' returning id",
        [id],
      );
      expect(finalized.rowCount).toBe(1);

      // Duplicate finalization via the guarded WHERE clause updates nothing.
      const dup = await admin.query(
        "update public.ai_usage_logs set request_status = 'error' where id = $1 and request_status = 'started' returning id",
        [id],
      );
      expect(dup.rowCount).toBe(0);

      // A direct second update is blocked by the lifecycle trigger.
      await expect(
        admin.query("update public.ai_usage_logs set request_status = 'error' where id = $1", [id]),
      ).rejects.toThrow(/already finalized and cannot be modified/);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("attempt lifecycle: identity fields cannot be changed on finalization and a started row cannot stay started", async () => {
    const owner = await makeUser("lifecycle-identity-owner");
    const group = randomUUID();
    try {
      const started = await admin.query<{ id: string }>(
        "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, feature_name, model_id, request_status) values ($1, 0, $2, 'idea_analysis', 'vendor/m', 'started') returning id",
        [group, owner],
      );
      const id = started.rows[0]!.id;

      await expect(
        admin.query("update public.ai_usage_logs set request_status = 'success', model_id = 'other' where id = $1", [id]),
      ).rejects.toThrow(/identity fields cannot be changed/);
      await expect(
        admin.query("update public.ai_usage_logs set request_status = 'started' where id = $1", [id]),
      ).rejects.toThrow(/finalization must set a terminal request_status/);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  it("attempt lifecycle: authenticated users cannot insert, update, or finalize usage rows", async () => {
    const owner = await makeUser("lifecycle-auth-owner");
    try {
      await expect(
        asUser(
          owner,
          "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, feature_name, model_id, request_status) values ($1, 0, $2, 'idea_analysis', 'vendor/m', 'started')",
          [randomUUID(), owner],
        ),
      ).rejects.toThrow(/permission denied|row-level security/i);
    } finally {
      await admin.query("delete from auth.users where id = $1", [owner]);
    }
  });

  describeMultiAccount("multi-account ledger (migration 0041)", () => {
    it("new columns exist, are nullable/defaulted, and existing-style inserts still work", async () => {
      const owner = await makeUser("ledger-cols-owner");
      const group = randomUUID();
      try {
        // Legacy-style insert (no account columns): defaults apply.
        const legacy = await admin.query<{
          id: string;
          provider_account_id: string | null;
          account_failover_used: boolean;
          account_failover_from: string | null;
        }>(
          "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, feature_name, model_id, request_status) values ($1, 0, $2, 'idea_analysis', 'vendor/m', 'started') returning id, provider_account_id, account_failover_used, account_failover_from",
          [group, owner],
        );
        expect(legacy.rows[0]).toMatchObject({
          provider_account_id: null,
          account_failover_used: false,
          account_failover_from: null,
        });

        // New-style insert with account identity.
        const withAccount = await admin.query<{ id: string; provider_account_id: string }>(
          "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, feature_name, model_id, request_status, provider_account_id, account_failover_used, account_failover_from) values ($1, 1, $2, 'idea_analysis', 'vendor/m', 'started', 'primary', true, 'backup') returning id, provider_account_id",
          [group, owner],
        );
        expect(withAccount.rows[0]?.provider_account_id).toBe("primary");

        // Check constraint rejects overlong / blank account ids.
        await expect(
          admin.query(
            "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, feature_name, model_id, request_status, provider_account_id) values ($1, 2, $2, 'idea_analysis', 'vendor/m', 'started', $3)",
            [group, owner, "x".repeat(61)],
          ),
        ).rejects.toThrow(/ai_usage_logs_provider_account_id_len/);
        await expect(
          admin.query(
            "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, feature_name, model_id, request_status, account_failover_from) values ($1, 3, $2, 'idea_analysis', 'vendor/m', 'started', '   ')",
            [group, owner],
          ),
        ).rejects.toThrow(/ai_usage_logs_account_failover_from_len/);
      } finally {
        await admin.query("delete from auth.users where id = $1", [owner]);
      }
    });

    it("account identity columns are immutable on finalization (IS DISTINCT FROM)", async () => {
      const owner = await makeUser("ledger-immutable-owner");
      const group = randomUUID();
      try {
        const started = await admin.query<{ id: string }>(
          "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, feature_name, model_id, request_status, provider_account_id) values ($1, 0, $2, 'idea_analysis', 'vendor/m', 'started', 'primary') returning id",
          [group, owner],
        );
        const id = started.rows[0]!.id;

        // Changing a non-null account id on finalization is rejected.
        await expect(
          admin.query(
            "update public.ai_usage_logs set request_status = 'success', provider_account_id = 'backup' where id = $1",
            [id],
          ),
        ).rejects.toThrow(/identity fields cannot be changed/);

        // Null -> value on a nullable column must ALSO be rejected (a plain <>
        // comparison would be NULL and silently pass).
        await expect(
          admin.query(
            "update public.ai_usage_logs set request_status = 'success', account_failover_from = 'backup' where id = $1",
            [id],
          ),
        ).rejects.toThrow(/identity fields cannot be changed/);
        await expect(
          admin.query(
            "update public.ai_usage_logs set request_status = 'success', account_failover_used = true where id = $1",
            [id],
          ),
        ).rejects.toThrow(/identity fields cannot be changed/);

        // Legacy-style finalization that leaves the account columns untouched works.
        const finalized = await admin.query(
          "update public.ai_usage_logs set request_status = 'success', finished_at = now() where id = $1 and request_status = 'started' returning id",
          [id],
        );
        expect(finalized.rowCount).toBe(1);
      } finally {
        await admin.query("delete from auth.users where id = $1", [owner]);
      }
    });

    it("cascade-preservation allows nulling user_id/project_id only when nothing else changes", async () => {
      const owner = await makeUser("ledger-cascade-only-owner");
      const project = randomUUID();
      try {
        await asUser(owner, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Cascade Only Proj')", [project, owner]);
        const started = await admin.query<{ id: string }>(
          "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, project_id, feature_name, model_id, request_status, provider_account_id, account_failover_used, account_failover_from) values ($1, 0, $2, $3, 'idea_analysis', 'vendor/m', 'started', 'primary', true, 'backup') returning id",
          [randomUUID(), owner, project],
        );
        const id = started.rows[0]!.id;

        // Pure cascade-style NULL of project_id (nothing else changes) is
        // allowed on a started row and preserves account identity + status.
        await admin.query("update public.ai_usage_logs set project_id = null where id = $1", [id]);
        const afterNull = await admin.query<{
          project_id: string | null;
          user_id: string | null;
          request_status: string;
          provider_account_id: string | null;
          account_failover_used: boolean;
          account_failover_from: string | null;
        }>(
          "select project_id, user_id, request_status, provider_account_id, account_failover_used, account_failover_from from public.ai_usage_logs where id = $1",
          [id],
        );
        expect(afterNull.rows[0]).toMatchObject({
          project_id: null,
          user_id: owner,
          request_status: "started",
          provider_account_id: "primary",
          account_failover_used: true,
          account_failover_from: "backup",
        });

        // The same cascade-style transition accompanied by ANY account column
        // change is rejected as an identity violation (not merely as an
        // unfinished finalization), even though request_status stays started.
        await expect(
          admin.query(
            "update public.ai_usage_logs set user_id = null, account_failover_from = 'changed' where id = $1",
            [id],
          ),
        ).rejects.toThrow(/identity fields cannot be changed/);
        await expect(
          admin.query(
            "update public.ai_usage_logs set user_id = null, account_failover_used = false where id = $1",
            [id],
          ),
        ).rejects.toThrow(/identity fields cannot be changed/);

        // Row is still intact: only the pure cascade null took effect.
        const intact = await admin.query<{ user_id: string | null; provider_account_id: string | null }>(
          "select user_id, provider_account_id from public.ai_usage_logs where id = $1",
          [id],
        );
        expect(intact.rows[0]).toMatchObject({ user_id: owner, provider_account_id: "primary" });
      } finally {
        await admin.query("delete from auth.users where id = $1", [owner]).catch(() => {});
      }
    });

    it("cascade deletion still nulls user_id/project_id without changing account columns", async () => {
      const owner = await makeUser("ledger-cascade-owner");
      const project = randomUUID();
      const group = randomUUID();
      try {
        await asUser(owner, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Cascade Proj')", [project, owner]);
        const started = await admin.query<{ id: string }>(
          "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, project_id, feature_name, model_id, request_status, provider_account_id, account_failover_used, account_failover_from) values ($1, 0, $2, $3, 'idea_analysis', 'vendor/m', 'started', 'primary', true, 'backup') returning id",
          [group, owner, project],
        );
        const id = started.rows[0]!.id;

        // Delete the project: FK cascade sets project_id null. The account
        // columns must be preserved unchanged.
        await admin.query("delete from public.projects where id = $1", [project]);
        const afterProjectDelete = await admin.query<{
          project_id: string | null;
          user_id: string | null;
          provider_account_id: string | null;
          account_failover_used: boolean;
          account_failover_from: string | null;
        }>(
          "select project_id, user_id, provider_account_id, account_failover_used, account_failover_from from public.ai_usage_logs where id = $1",
          [id],
        );
        expect(afterProjectDelete.rows[0]).toMatchObject({
          project_id: null,
          user_id: owner,
          provider_account_id: "primary",
          account_failover_used: true,
          account_failover_from: "backup",
        });

        // A cascade-style update that also tries to change an account column is
        // rejected by the cascade-preservation branch.
        const other = await makeUser("ledger-cascade-other");
        try {
          const project2 = randomUUID();
          await asUser(other, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Cascade Proj 2')", [project2, other]);
          const row2 = await admin.query<{ id: string }>(
            "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, project_id, feature_name, model_id, request_status, provider_account_id) values ($1, 0, $2, $3, 'idea_analysis', 'vendor/m', 'started', 'primary') returning id",
            [randomUUID(), other, project2],
          );
          await expect(
            admin.query(
              "update public.ai_usage_logs set project_id = null, provider_account_id = 'changed' where id = $1",
              [row2.rows[0]!.id],
            ),
          ).rejects.toThrow(/identity fields cannot be changed/);
        } finally {
          await admin.query("delete from auth.users where id = $1", [other]);
        }

        // Delete the user: FK cascade sets user_id null, account columns intact.
        await admin.query("delete from auth.users where id = $1", [owner]);
        const afterUserDelete = await admin.query<{
          user_id: string | null;
          provider_account_id: string | null;
          account_failover_used: boolean;
          account_failover_from: string | null;
        }>(
          "select user_id, provider_account_id, account_failover_used, account_failover_from from public.ai_usage_logs where id = $1",
          [id],
        );
        expect(afterUserDelete.rows[0]).toMatchObject({
          user_id: null,
          provider_account_id: "primary",
          account_failover_used: true,
          account_failover_from: "backup",
        });
      } finally {
        await admin.query("delete from auth.users where id = $1", [owner]).catch(() => {});
      }
    });
  });
});
