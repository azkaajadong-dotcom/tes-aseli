import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { randomUUID } from "node:crypto";

/**
 * Phase P — database behavior of public.consume_http_rate_limit (migration
 * 0036): atomic rolling window, serialized concurrent requests, per-bucket /
 * per-subject isolation, pruning, and session-derived AI subjects.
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

const describeDb = REQUIRE_DB ? describe : describe.skipIf(!dbAvailable);

function hex(seed: string): string {
  // 64 hex chars, deterministic per seed.
  let out = "";
  for (let i = 0; i < 64; i += 1) {
    const code = seed.charCodeAt(i % seed.length) + i;
    out += (code % 16).toString(16);
  }
  return out;
}

describeDb("HTTP rate limit database function (migration 0036)", () => {
  const admin = new Client({ connectionString: TEST_DATABASE_URL });
  const userId = randomUUID();

  async function asAnon<T extends Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    try {
      await client.query("begin");
      await client.query("set local role anon");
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
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb) on conflict (id) do nothing",
      [userId, `rl-db-${userId}@test.local`, JSON.stringify({ display_name: "RL DB" })],
    );
  });

  afterAll(async () => {
    await admin.query("delete from auth.users where id = $1", [userId]);
    await admin.end();
  });

  it("allows up to the limit inside the window, then denies with retry_after_seconds", async () => {
    const subject = hex(`basic-${randomUUID()}`);
    for (let i = 0; i < 3; i += 1) {
      const rows = await asAnon<{ allowed: boolean; remaining: number; retry_after_seconds: number }>(
        "select * from public.consume_http_rate_limit('auth_login', $1, 3, 60)",
        [subject],
      );
      expect(rows[0]).toMatchObject({ allowed: true, remaining: 2 - i, retry_after_seconds: 0 });
    }
    const denied = await asAnon<{ allowed: boolean; remaining: number; retry_after_seconds: number }>(
      "select * from public.consume_http_rate_limit('auth_login', $1, 3, 60)",
      [subject],
    );
    expect(denied[0]?.allowed).toBe(false);
    expect(denied[0]?.remaining).toBe(0);
    expect(denied[0]?.retry_after_seconds).toBeGreaterThanOrEqual(1);
    expect(denied[0]?.retry_after_seconds).toBeLessThanOrEqual(60);
  });

  it("serializes concurrent requests so a limit can never be raced past", async () => {
    const subject = hex(`race-${randomUUID()}`);
    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        asAnon<{ allowed: boolean }>(
          "select * from public.consume_http_rate_limit('auth_register', $1, 3, 60)",
          [subject],
        ),
      ),
    );
    expect(results.filter((r) => r[0]?.allowed === true)).toHaveLength(3);
    expect(results.filter((r) => r[0]?.allowed === false)).toHaveLength(9);
    const stored = await admin.query(
      "select count(*)::int as n from public.http_rate_limit_events where bucket = 'auth_register' and subject = $1",
      [subject],
    );
    expect(stored.rows[0]?.n).toBe(3);
  });

  it("isolates buckets and subjects; events outside the window no longer count (fixed 24h retention)", async () => {
    const a = hex(`iso-a-${randomUUID()}`);
    const b = hex(`iso-b-${randomUUID()}`);

    await asAnon("select * from public.consume_http_rate_limit('auth_login', $1, 1, 60)", [a]);
    const blockedA = await asAnon<{ allowed: boolean }>(
      "select * from public.consume_http_rate_limit('auth_login', $1, 1, 60)",
      [a],
    );
    expect(blockedA[0]?.allowed).toBe(false);
    // Different subject: allowed.
    const allowedB = await asAnon<{ allowed: boolean }>(
      "select * from public.consume_http_rate_limit('auth_login', $1, 1, 60)",
      [b],
    );
    expect(allowedB[0]?.allowed).toBe(true);
    // Same subject, different bucket: allowed.
    const allowedOtherBucket = await asAnon<{ allowed: boolean }>(
      "select * from public.consume_http_rate_limit('auth_register', $1, 1, 60)",
      [a],
    );
    expect(allowedOtherBucket[0]?.allowed).toBe(true);

    // Age the subject's event beyond the window: it no longer counts, so the
    // next call is allowed. It is kept until the fixed 24h retention (a
    // caller-supplied window never prunes: that was the prune bypass fixed in
    // migration 0038).
    await admin.query(
      "update public.http_rate_limit_events set created_at = now() - interval '2 minutes' where bucket = 'auth_login' and subject = $1",
      [a],
    );
    const afterWindow = await asAnon<{ allowed: boolean }>(
      "select * from public.consume_http_rate_limit('auth_login', $1, 1, 60)",
      [a],
    );
    expect(afterWindow[0]?.allowed).toBe(true);
    const retained = await admin.query(
      "select count(*)::int as n from public.http_rate_limit_events where bucket = 'auth_login' and subject = $1",
      [a],
    );
    expect(retained.rows[0]?.n).toBe(2);

    // Once the old event is past the fixed 24h retention it is pruned.
    await admin.query(
      "update public.http_rate_limit_events set created_at = now() - interval '25 hours' where bucket = 'auth_login' and subject = $1 and created_at < now() - interval '1 hour'",
      [a],
    );
    await asAnon("select * from public.consume_http_rate_limit('auth_login', $1, 5, 60)", [a]);
    const pruned = await admin.query(
      "select count(*)::int as n from public.http_rate_limit_events where bucket = 'auth_login' and subject = $1 and created_at < now() - interval '1 hour'",
      [a],
    );
    expect(pruned.rows[0]?.n).toBe(0);
  });

  it("cannot be tricked into pruning recent events via a tiny caller-supplied window (prune-bypass regression)", async () => {
    // An attacker calls the RPC directly with a 1-second window hoping to
    // erase its own bucket history and reset the limit.
    const subject = hex(`prune-${randomUUID()}`);
    for (let i = 0; i < 3; i += 1) {
      await asAnon("select * from public.consume_http_rate_limit('auth_login', $1, 3, 60)", [subject]);
    }
    // Make the events slightly older than 1s but still inside the 60s window.
    await admin.query(
      "update public.http_rate_limit_events set created_at = now() - interval '5 seconds' where bucket = 'auth_login' and subject = $1",
      [subject],
    );
    const bypass = await asAnon<{ allowed: boolean }>(
      "select * from public.consume_http_rate_limit('auth_login', $1, 3, 1)",
      [subject],
    );
    // 1s window sees zero events (all are 5s old) -> that one call is allowed,
    // but the events must NOT have been deleted.
    expect(bypass[0]?.allowed).toBe(true);
    const stored = await admin.query(
      "select count(*)::int as n from public.http_rate_limit_events where bucket = 'auth_login' and subject = $1",
      [subject],
    );
    expect(stored.rows[0]?.n).toBe(4);
    // The real 60s window still sees the original three events and denies.
    const real = await asAnon<{ allowed: boolean }>(
      "select * from public.consume_http_rate_limit('auth_login', $1, 3, 60)",
      [subject],
    );
    expect(real[0]?.allowed).toBe(false);
  });

  it("derives the ai_invoke subject from the verified session user and rejects anonymous callers", async () => {
    await expect(
      asAnon("select * from public.consume_http_rate_limit('ai_invoke', $1, 5, 60)", [hex("anon-ai")]),
    ).rejects.toThrow(/authentication required/i);

    // Any caller-supplied subject is ignored: repeated calls share the
    // auth.uid() bucket regardless of the subject argument.
    await admin.query(
      "delete from public.http_rate_limit_events where bucket = 'ai_invoke' and subject = $1",
      [userId],
    );
    const first = await asUser<{ allowed: boolean }>(
      userId,
      "select * from public.consume_http_rate_limit('ai_invoke', $1, 2, 60)",
      [hex("chosen-one")],
    );
    const second = await asUser<{ allowed: boolean }>(
      userId,
      "select * from public.consume_http_rate_limit('ai_invoke', $1, 2, 60)",
      [hex("chosen-two")],
    );
    const third = await asUser<{ allowed: boolean }>(
      userId,
      "select * from public.consume_http_rate_limit('ai_invoke', $1, 2, 60)",
      [hex("chosen-three")],
    );
    expect(first[0]?.allowed).toBe(true);
    expect(second[0]?.allowed).toBe(true);
    expect(third[0]?.allowed).toBe(false);

    const stored = await admin.query(
      "select distinct subject from public.http_rate_limit_events where bucket = 'ai_invoke' and subject = $1",
      [userId],
    );
    expect(stored.rows).toHaveLength(1);
  });

  it("rejects invalid buckets, limits, windows and malformed subjects; keeps the table private", async () => {
    await expect(
      asAnon("select * from public.consume_http_rate_limit('unknown_bucket', $1, 5, 60)", [hex("bad")]),
    ).rejects.toThrow(/invalid rate limit bucket/i);
    await expect(
      asAnon("select * from public.consume_http_rate_limit('auth_login', $1, 0, 60)", [hex("bad")]),
    ).rejects.toThrow(/invalid rate limit/i);
    await expect(
      asAnon("select * from public.consume_http_rate_limit('auth_login', $1, 5, 0)", [hex("bad")]),
    ).rejects.toThrow(/invalid rate limit window/i);
    await expect(
      asAnon("select * from public.consume_http_rate_limit('auth_login', 'short', 5, 60)"),
    ).rejects.toThrow(/invalid rate limit subject/i);
    await expect(
      asAnon("select * from public.consume_http_rate_limit('auth_login', 'ZZZZZZZZZZZZZZZZZZZZZZZZ', 5, 60)"),
    ).rejects.toThrow(/invalid rate limit subject/i);

    // Table privileges are not granted to clients and RLS returns no rows.
    await expect(
      asAnon("select * from public.http_rate_limit_events"),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asUser(userId, "select * from public.http_rate_limit_events"),
    ).rejects.toThrow(/permission denied/i);
  });
});
